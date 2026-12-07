import logging
from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.cabeceras import SIN_CACHE
from app.api.fechas import RangoFechas, validar_rango_fechas
from app.bd import obtener_sesion
from app.esquemas import (
    SERVICIO_NO_DISPONIBLE,
    Error,
    RespuestaJSONDecimal,
    ResumenOperacion,
)
from app.repositorios.resumen import RepositorioResumen

router = APIRouter(prefix="/api/resumen", tags=["Resumen"])

logger = logging.getLogger(__name__)


def obtener_repositorio_resumen(
    sesion: Annotated[AsyncSession, Depends(obtener_sesion)],
) -> RepositorioResumen:
    return RepositorioResumen(sesion)


@router.get(
    "",
    response_class=RespuestaJSONDecimal,
    response_model=ResumenOperacion,
    summary="Consultar resumen operativo y de integración",
    operation_id="consultarResumen",
    responses={
        503: {
            "model": Error,
            "description": "La base de datos no está disponible.",
        }
    },
)
async def consultar_resumen(
    repositorio: Annotated[RepositorioResumen, Depends(obtener_repositorio_resumen)],
    rango: Annotated[RangoFechas, Depends(validar_rango_fechas)],
) -> RespuestaJSONDecimal:
    try:
        resumen = await repositorio.consultar(rango.desde, rango.hasta)
    except Exception:
        logger.exception("No se pudo consultar el resumen operativo")
        return RespuestaJSONDecimal(
            SERVICIO_NO_DISPONIBLE.model_dump(), status_code=503, headers=SIN_CACHE
        )
    return RespuestaJSONDecimal(
        ResumenOperacion.model_validate(resumen).model_dump(), headers=SIN_CACHE
    )
