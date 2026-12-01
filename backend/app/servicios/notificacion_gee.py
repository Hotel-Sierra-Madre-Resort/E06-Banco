import asyncio
import logging
from collections.abc import Awaitable, Callable

import httpx

from app.esquemas import EdoTransf, serializar_json_decimal

PREFIJO_FOLIO_GEE = "GEE-"
ESPERAS_REINTENTO_SEGUNDOS: tuple[float, ...] = (0, 1, 5, 30)
MAX_CONCURRENCIA_GEE = 20
MAX_EN_COLA_GEE = 100
MAX_CUERPO_LOG = 300

logger = logging.getLogger(__name__)


def debe_notificar_gee(folio_solicitud: str | None) -> bool:
    return folio_solicitud is not None and folio_solicitud.startswith(PREFIJO_FOLIO_GEE)


def sanear_cuerpo_log(texto: str) -> str:
    return " ".join(texto[:MAX_CUERPO_LOG].split())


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
        self._esperas = esperas
        self._cliente_propio = cliente is None
        self._cliente = cliente or httpx.AsyncClient(timeout=timeout_s, follow_redirects=False)
        self._semaforo = asyncio.Semaphore(max_concurrencia)
        self._max_en_cola = max_en_cola
        self._en_vuelo = 0
        self._dormir = dormir

    async def cerrar(self) -> None:
        if self._cliente_propio:
            await self._cliente.aclose()

    async def _enviar_intento(
        self, cuerpo: bytes, folio_operacion: str, folio_solicitud: str
    ) -> bool:
        try:
            async with self._semaforo:
                respuesta = await self._cliente.post(
                    self._url,
                    content=cuerpo,
                    headers={"Content-Type": "application/json"},
                )
        except httpx.HTTPError as error:
            logger.warning(
                "Error de red al notificar a GEE %s (%s): %s",
                folio_operacion,
                folio_solicitud,
                error,
            )
            return False

        if 200 <= respuesta.status_code < 300:
            logger.info(
                "GEE notificada %s (%s): HTTP %s",
                folio_operacion,
                folio_solicitud,
                respuesta.status_code,
            )
            return True

        if respuesta.status_code < 500:
            logger.warning(
                "GEE rechazó %s (%s) con HTTP %s: %s",
                folio_operacion,
                folio_solicitud,
                respuesta.status_code,
                sanear_cuerpo_log(respuesta.text),
            )
            return True

        logger.warning(
            "GEE respondió HTTP %s para %s (%s); se reintenta",
            respuesta.status_code,
            folio_operacion,
            folio_solicitud,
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
            for espera in self._esperas:
                if espera > 0:
                    await self._dormir(espera)
                if await self._enviar_intento(cuerpo, folio_operacion, folio_solicitud):
                    return

            logger.error(
                "No se pudo notificar a GEE tras %d intentos: %s (%s)",
                len(self._esperas),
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
