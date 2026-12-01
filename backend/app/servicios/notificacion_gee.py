import asyncio
import logging
from collections.abc import Awaitable, Callable

import httpx

from app.esquemas import EdoTransf, serializar_json_decimal

PREFIJO_FOLIO_GEE = "GEE-"
ESPERAS_REINTENTO_SEGUNDOS: tuple[float, ...] = (0, 1, 5, 30)
MAX_CONCURRENCIA_GEE = 20
MAX_CUERPO_LOG = 300

logger = logging.getLogger(__name__)


def debe_notificar_gee(folio_solicitud: str | None) -> bool:
    return folio_solicitud is not None and folio_solicitud.startswith(PREFIJO_FOLIO_GEE)


class NotificadorGEE:
    def __init__(
        self,
        url: str,
        *,
        timeout_s: float = 10.0,
        esperas: tuple[float, ...] = ESPERAS_REINTENTO_SEGUNDOS,
        max_concurrencia: int = MAX_CONCURRENCIA_GEE,
        cliente: httpx.AsyncClient | None = None,
        dormir: Callable[[float], Awaitable[None]] = asyncio.sleep,
    ) -> None:
        self._url = url
        self._esperas = esperas
        self._cliente_propio = cliente is None
        self._cliente = cliente or httpx.AsyncClient(timeout=timeout_s)
        self._semaforo = asyncio.Semaphore(max_concurrencia)
        self._dormir = dormir

    async def cerrar(self) -> None:
        if self._cliente_propio:
            await self._cliente.aclose()

    async def notificar(self, comprobante: EdoTransf) -> None:
        if not debe_notificar_gee(comprobante.folio_solicitud):
            return

        folio_operacion = comprobante.folio_operacion
        folio_solicitud = comprobante.folio_solicitud

        try:
            cuerpo = serializar_json_decimal(comprobante.model_dump())
            for espera in self._esperas:
                if espera > 0:
                    await self._dormir(espera)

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
                    continue

                if 200 <= respuesta.status_code < 300:
                    logger.info(
                        "GEE notificada %s (%s): HTTP %s",
                        folio_operacion,
                        folio_solicitud,
                        respuesta.status_code,
                    )
                    return

                if respuesta.status_code < 500:
                    logger.warning(
                        "GEE rechazó %s (%s) con HTTP %s: %s",
                        folio_operacion,
                        folio_solicitud,
                        respuesta.status_code,
                        respuesta.text[:MAX_CUERPO_LOG],
                    )
                    return

                logger.warning(
                    "GEE respondió HTTP %s para %s (%s); se reintenta",
                    respuesta.status_code,
                    folio_operacion,
                    folio_solicitud,
                )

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
