import json
import logging
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.bd import obtener_sesion
from app.esquemas import EdoTransf, Error, RespuestaJSONDecimal
from app.repositorios.cuentas import RepositorioCuentas
from app.repositorios.transacciones import RepositorioTransacciones
from app.servicios.procesador import ProcesadorTransacciones
from app.servicios.reglas import validar_solicitud

router = APIRouter(prefix="/api/transacciones", tags=["Transacciones"])

logger = logging.getLogger(__name__)

JSON_INVALIDO = Error(
    error="JSON_INVALIDO", mensaje="El cuerpo de la solicitud no es un objeto JSON válido."
)
SERVICIO_NO_DISPONIBLE = Error(
    error="SERVICIO_NO_DISPONIBLE",
    mensaje="El servicio no está disponible; intente de nuevo más tarde.",
)


def obtener_procesador(
    sesion: Annotated[AsyncSession, Depends(obtener_sesion)],
) -> ProcesadorTransacciones:
    return ProcesadorTransacciones(
        sesion, RepositorioCuentas(sesion), RepositorioTransacciones(sesion)
    )


def leer_objeto_json(cuerpo: bytes) -> dict[str, object] | None:
    try:
        datos = json.loads(cuerpo, parse_float=Decimal)
    except ValueError, RecursionError:
        return None
    return datos if isinstance(datos, dict) else None


@router.post("", response_class=RespuestaJSONDecimal)
async def procesar_transaccion(
    request: Request,
    procesador: Annotated[ProcesadorTransacciones, Depends(obtener_procesador)],
) -> RespuestaJSONDecimal:
    datos = leer_objeto_json(await request.body())
    if datos is None:
        return RespuestaJSONDecimal(JSON_INVALIDO.model_dump(), status_code=400)

    solicitud = validar_solicitud(datos)
    try:
        transaccion = await procesador.procesar(solicitud)
    except Exception:
        logger.exception("No se pudo registrar la transacción, ni siquiera como R05")
        return RespuestaJSONDecimal(SERVICIO_NO_DISPONIBLE.model_dump(), status_code=503)
    return RespuestaJSONDecimal(EdoTransf.desde_transaccion(transaccion).model_dump())
