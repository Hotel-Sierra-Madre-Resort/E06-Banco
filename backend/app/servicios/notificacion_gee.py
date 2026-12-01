import asyncio
import logging
import re
from collections.abc import Awaitable, Callable
from typing import TypeGuard

import httpx

from app.esquemas import EdoTransf, serializar_json_decimal

PREFIJO_FOLIO_GEE = "GEE-"
ESPERAS_REINTENTO_SEGUNDOS: tuple[float, ...] = (0, 1, 5, 30)
MAX_CONCURRENCIA_GEE = 20
MAX_EN_COLA_GEE = 100
MAX_CUERPO_LOG = 300
MAX_BYTES_RESPUESTA_LOG = MAX_CUERPO_LOG * 4
PATRON_CONTROL = re.compile(r"[\x00-\x1f\x7f-\x9f]+")

logger = logging.getLogger(__name__)


def debe_notificar_gee(folio_solicitud: str | None) -> TypeGuard[str]:
    return folio_solicitud is not None and folio_solicitud.startswith(PREFIJO_FOLIO_GEE)


def sanear_cuerpo_log(texto: str) -> str:
    return " ".join(PATRON_CONTROL.sub(" ", texto[:MAX_CUERPO_LOG]).split())


async def leer_fragmento_error(respuesta: httpx.Response) -> str:
    fragmentos = bytearray()
    async for trozo in respuesta.aiter_bytes():
        faltan = MAX_BYTES_RESPUESTA_LOG - len(fragmentos)
        if faltan <= 0:
            break
        fragmentos.extend(trozo[:faltan])
        if len(fragmentos) >= MAX_BYTES_RESPUESTA_LOG:
            break
    return sanear_cuerpo_log(fragmentos.decode("utf-8", errors="replace"))


class NotificadorGEE:
    def __init__(
        self,
        url: str,
        *,
        timeout_s: float = 10.0,
        esperas: tuple[float, ...] = ESPERAS_REINTENTO_SEGUNDOS,
        max_concurrencia: int = MAX_CONCURRENCIA_GEE,
        max_en_cola: int = MAX_EN_COLA_GEE,
        cliente: httpx.AsyncClient | None = None,
        dormir: Callable[[float], Awaitable[None]] = asyncio.sleep,
    ) -> None:
        self._url = url
        self._timeout_s = timeout_s
        self._esperas = esperas
        self._cliente_propio = cliente is None
        self._cliente = cliente or httpx.AsyncClient(
            timeout=timeout_s,
            follow_redirects=False,
            trust_env=False,
            limits=httpx.Limits(
                max_connections=max_concurrencia,
                max_keepalive_connections=max_concurrencia,
            ),
        )
        self._semaforo = asyncio.Semaphore(max_concurrencia)
        self._max_en_cola = max_en_cola
        self._en_vuelo = 0
        self._dormir = dormir

    async def cerrar(self) -> None:
        if self._cliente_propio:
            await self._cliente.aclose()

    async def _enviar_intento(
        self,
        cuerpo: bytes,
        folio_operacion: str,
        folio_solicitud: str,
        intento: int,
        total_intentos: int,
    ) -> bool:
        try:
            async with (
                self._semaforo,
                asyncio.timeout(self._timeout_s),
                self._cliente.stream(
                    "POST",
                    self._url,
                    content=cuerpo,
                    headers={"Content-Type": "application/json"},
                ) as respuesta,
            ):
                if 200 <= respuesta.status_code < 300:
                    logger.info(
                        "GEE notificada %s (%s): HTTP %s",
                        folio_operacion,
                        folio_solicitud,
                        respuesta.status_code,
                    )
                    return True

                if respuesta.status_code < 500:
                    detalle = await leer_fragmento_error(respuesta)
                    logger.warning(
                        "GEE rechazó %s (%s) con HTTP %s: %s",
                        folio_operacion,
                        folio_solicitud,
                        respuesta.status_code,
                        detalle,
                    )
                    return True

                logger.warning(
                    "GEE respondió HTTP %s para %s (%s) (intento %d/%d)",
                    respuesta.status_code,
                    folio_operacion,
                    folio_solicitud,
                    intento,
                    total_intentos,
                )
                return False
        except (httpx.HTTPError, TimeoutError) as error:
            detalle = sanear_cuerpo_log(str(error))
            logger.warning(
                "Error de red al notificar a GEE %s (%s) (intento %d/%d): %s%s",
                folio_operacion,
                folio_solicitud,
                intento,
                total_intentos,
                type(error).__name__,
                f": {detalle}" if detalle else "",
            )
            return False

    async def notificar(self, comprobante: EdoTransf) -> None:
        if not debe_notificar_gee(comprobante.folio_solicitud):
            return

        folio_operacion = comprobante.folio_operacion
        folio_solicitud = comprobante.folio_solicitud

        if self._en_vuelo >= self._max_en_cola:
            logger.warning(
                "Cola de notificaciones a GEE llena (%d); se omite %s (%s)",
                self._max_en_cola,
                folio_operacion,
                folio_solicitud,
            )
            return

        self._en_vuelo += 1
        try:
            cuerpo = serializar_json_decimal(comprobante.model_dump())
            total_intentos = len(self._esperas)
            for intento, espera in enumerate(self._esperas, start=1):
                if espera > 0:
                    await self._dormir(espera)
                if await self._enviar_intento(
                    cuerpo, folio_operacion, folio_solicitud, intento, total_intentos
                ):
                    return

            logger.error(
                "No se pudo notificar a GEE tras %d intentos: %s (%s)",
                total_intentos,
                folio_operacion,
                folio_solicitud,
            )
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception(
                "Error inesperado al notificar a GEE %s (%s)",
                folio_operacion,
                folio_solicitud,
            )
        finally:
            self._en_vuelo -= 1
