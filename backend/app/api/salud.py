import logging
from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.cabeceras import SIN_CACHE
from app.bd import obtener_sesion
from app.esquemas import SERVICIO_NO_DISPONIBLE, Error, EstadoSalud
from app.repositorios.salud import verificar_conexion

router = APIRouter(prefix="/api/salud", tags=["Sistema"])

logger = logging.getLogger(__name__)


@router.get(
    "",
    response_model=EstadoSalud,
    summary="Consultar estado del servicio",
    operation_id="consultarSalud",
    responses={
        503: {
            "model": Error,
            "description": "La base de datos no está disponible.",
        }
    },
)
async def consultar_salud(
    sesion: Annotated[AsyncSession, Depends(obtener_sesion)],
) -> JSONResponse:
    try:
        await verificar_conexion(sesion)
    except Exception as error:
        # Sin traceback ni detalles internos: con la base caída, Auto 15s lo repite por pestaña.
        logger.warning(
            "Fallo en verificación de salud contra la base de datos: %s", type(error).__name__
        )
        return JSONResponse(SERVICIO_NO_DISPONIBLE.model_dump(), status_code=503, headers=SIN_CACHE)
    return JSONResponse(
        EstadoSalud(estatus="ok", base_de_datos="ok").model_dump(), headers=SIN_CACHE
    )
