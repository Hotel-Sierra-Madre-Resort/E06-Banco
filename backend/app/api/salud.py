import logging
from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.bd import obtener_sesion
from app.esquemas import SERVICIO_NO_DISPONIBLE, Error, EstadoSalud

router = APIRouter(prefix="/api/salud", tags=["Sistema"])

logger = logging.getLogger(__name__)
SIN_CACHE = {"Cache-Control": "no-store"}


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
        await sesion.execute(text("SELECT 1"))
    except Exception:
        logger.exception("Fallo en verificación de salud contra la base de datos")
        return JSONResponse(SERVICIO_NO_DISPONIBLE.model_dump(), status_code=503, headers=SIN_CACHE)
    return JSONResponse(
        EstadoSalud(estatus="ok", base_de_datos="ok").model_dump(), headers=SIN_CACHE
    )
