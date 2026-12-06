import logging
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.cabeceras import SIN_CACHE
from app.bd import obtener_sesion
from app.dominio import EstatusCuenta, SistemaSolicitante, TipoCliente
from app.esquemas import (
    SERVICIO_NO_DISPONIBLE,
    Error,
    ListadoCuentas,
    RespuestaJSONDecimal,
    ResumenCuenta,
)
from app.repositorios.cuentas import FiltrosCuentas, RepositorioCuentas

router = APIRouter(prefix="/api/cuentas", tags=["Cuentas"])

logger = logging.getLogger(__name__)


def obtener_repositorio_cuentas(
    sesion: Annotated[AsyncSession, Depends(obtener_sesion)],
) -> RepositorioCuentas:
    return RepositorioCuentas(sesion)


@router.get(
    "",
    response_class=RespuestaJSONDecimal,
    response_model=ListadoCuentas,
    summary="Listar cuentas visibles con filtros y paginación",
    operation_id="listarCuentas",
    responses={
        503: {
            "model": Error,
            "description": "La base de datos no está disponible.",
        }
    },
)
async def listar_cuentas(
    repositorio: Annotated[RepositorioCuentas, Depends(obtener_repositorio_cuentas)],
    q: Annotated[str | None, Query(max_length=120, pattern=r"^[^\x00]*$")] = None,
    sistema: SistemaSolicitante | None = None,
    tipo_cliente: TipoCliente | None = None,
    estatus: EstatusCuenta | None = None,
    limite: Annotated[int, Query(ge=1, le=500)] = 100,
    desplazamiento: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
) -> RespuestaJSONDecimal:
    filtros = FiltrosCuentas(
        q=q,
        sistema=sistema,
        tipo_cliente=tipo_cliente,
        estatus=estatus,
    )
    try:
        cuentas, total = await repositorio.listar(filtros, limite, desplazamiento)
    except Exception:
        logger.exception("No se pudo consultar el listado de cuentas")
        return RespuestaJSONDecimal(
            SERVICIO_NO_DISPONIBLE.model_dump(), status_code=503, headers=SIN_CACHE
        )
    respuesta = ListadoCuentas(
        total=total,
        limite=limite,
        desplazamiento=desplazamiento,
        cuentas=[
            ResumenCuenta(
                numero_cuenta=c.numero_cuenta,
                titular=c.titular,
                tipo_cliente=c.tipo_cliente,
                estatus=c.estatus,
                saldo=c.saldo,
                fecha_apertura=c.fecha_apertura,
                sistema=c.sistema,
                ultimo_movimiento=c.ultimo_movimiento,
            )
            for c in cuentas
        ],
    )
    return RespuestaJSONDecimal(respuesta.model_dump(), headers=SIN_CACHE)
