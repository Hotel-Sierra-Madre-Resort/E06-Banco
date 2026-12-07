import logging
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.cabeceras import SIN_CACHE
from app.api.fechas import RangoFechas, validar_rango_fechas
from app.bd import obtener_sesion
from app.dominio import OrigenTransaccion, TipoMovimiento, TipoOperacion
from app.esquemas import (
    SERVICIO_NO_DISPONIBLE,
    Error,
    ListadoMovimientos,
    MovimientoLibro,
    NumeroCuenta,
    RespuestaJSONDecimal,
)
from app.repositorios.movimientos import FiltrosMovimientos, RepositorioMovimientos

router = APIRouter(prefix="/api/movimientos", tags=["Movimientos"])

logger = logging.getLogger(__name__)


def obtener_repositorio_movimientos(
    sesion: Annotated[AsyncSession, Depends(obtener_sesion)],
) -> RepositorioMovimientos:
    return RepositorioMovimientos(sesion)


@router.get(
    "",
    response_class=RespuestaJSONDecimal,
    response_model=ListadoMovimientos,
    summary="Listar los cargos y abonos de todas las cuentas",
    operation_id="listarMovimientos",
    responses={
        503: {
            "model": Error,
            "description": "La base de datos no está disponible.",
        }
    },
)
async def listar_movimientos(
    repositorio: Annotated[RepositorioMovimientos, Depends(obtener_repositorio_movimientos)],
    rango: Annotated[RangoFechas, Depends(validar_rango_fechas)],
    q: Annotated[str | None, Query(max_length=120, pattern=r"^[^\x00]*$")] = None,
    numero_cuenta: Annotated[NumeroCuenta | None, Query()] = None,
    tipo_movimiento: TipoMovimiento | None = None,
    tipo_operacion: TipoOperacion | None = None,
    sistema_solicitante: OrigenTransaccion | None = None,
    limite: Annotated[int, Query(ge=1, le=500)] = 100,
    desplazamiento: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
) -> RespuestaJSONDecimal:
    filtros = FiltrosMovimientos(
        q=q,
        numero_cuenta=numero_cuenta,
        tipo_movimiento=tipo_movimiento,
        tipo_operacion=tipo_operacion,
        sistema_solicitante=sistema_solicitante,
        desde=rango.desde,
        hasta=rango.hasta,
    )
    try:
        filas, total = await repositorio.listar(filtros, limite, desplazamiento)
    except Exception:
        logger.exception("No se pudo consultar el libro de movimientos")
        return RespuestaJSONDecimal(
            SERVICIO_NO_DISPONIBLE.model_dump(), status_code=503, headers=SIN_CACHE
        )
    respuesta = ListadoMovimientos(
        total=total,
        limite=limite,
        desplazamiento=desplazamiento,
        movimientos=[MovimientoLibro.model_validate(fila) for fila in filas],
    )
    return RespuestaJSONDecimal(respuesta.model_dump(), headers=SIN_CACHE)
