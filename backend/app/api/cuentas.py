import logging
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.cabeceras import SIN_CACHE
from app.api.fechas import RangoFechas, validar_rango_fechas
from app.bd import obtener_sesion
from app.dominio import EstatusCuenta, SistemaSolicitante, TipoCliente
from app.esquemas import (
    SERVICIO_NO_DISPONIBLE,
    DetalleCuenta,
    Error,
    EstadoCuenta,
    ListadoCuentas,
    MovimientoCuenta,
    PeriodoEstadoCuenta,
    RespuestaJSONDecimal,
    ResumenCuenta,
)
from app.repositorios.cuentas import FiltrosCuentas, RepositorioCuentas

router = APIRouter(prefix="/api/cuentas", tags=["Cuentas"])

logger = logging.getLogger(__name__)

CUENTA_NO_ENCONTRADA = Error(
    error="CUENTA_NO_ENCONTRADA",
    mensaje="No existe una cuenta con el número indicado.",
)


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


@router.get(
    "/{numero_cuenta}",
    response_class=RespuestaJSONDecimal,
    response_model=DetalleCuenta,
    summary="Consultar detalle de una cuenta visible",
    operation_id="consultarCuenta",
    responses={
        404: {
            "model": Error,
            "description": "No existe una cuenta visible con ese número.",
        },
        503: {
            "model": Error,
            "description": "La base de datos no está disponible.",
        },
    },
)
async def consultar_cuenta(
    numero_cuenta: str,
    repositorio: Annotated[RepositorioCuentas, Depends(obtener_repositorio_cuentas)],
) -> RespuestaJSONDecimal:
    try:
        detalle = await repositorio.obtener_detalle(numero_cuenta)
    except Exception:
        logger.exception("No se pudo consultar el detalle de la cuenta %r", numero_cuenta)
        return RespuestaJSONDecimal(
            SERVICIO_NO_DISPONIBLE.model_dump(), status_code=503, headers=SIN_CACHE
        )
    if detalle is None:
        return RespuestaJSONDecimal(
            CUENTA_NO_ENCONTRADA.model_dump(), status_code=404, headers=SIN_CACHE
        )
    respuesta = DetalleCuenta(
        numero_cuenta=detalle.numero_cuenta,
        titular=detalle.titular,
        tipo_cliente=detalle.tipo_cliente,
        estatus=detalle.estatus,
        saldo=detalle.saldo,
        fecha_apertura=detalle.fecha_apertura,
        sistema=detalle.sistema,
        ultimo_movimiento=detalle.ultimo_movimiento,
        transacciones_rechazadas=detalle.transacciones_rechazadas,
    )
    return RespuestaJSONDecimal(respuesta.model_dump(), headers=SIN_CACHE)


@router.get(
    "/{numero_cuenta}/movimientos",
    response_class=RespuestaJSONDecimal,
    response_model=EstadoCuenta,
    summary="Consultar estado de cuenta y movimientos por periodo",
    operation_id="listarMovimientosCuenta",
    responses={
        404: {
            "model": Error,
            "description": "No existe una cuenta visible con ese número.",
        },
        503: {
            "model": Error,
            "description": "La base de datos no está disponible.",
        },
    },
)
async def listar_movimientos_cuenta(
    numero_cuenta: str,
    repositorio: Annotated[RepositorioCuentas, Depends(obtener_repositorio_cuentas)],
    rango: Annotated[RangoFechas, Depends(validar_rango_fechas)],
    limite: Annotated[int, Query(ge=1, le=500)] = 100,
    desplazamiento: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
) -> RespuestaJSONDecimal:
    try:
        estado = await repositorio.listar_movimientos(
            numero_cuenta, rango.desde, rango.hasta, limite, desplazamiento
        )
    except Exception:
        logger.exception("No se pudo consultar el estado de cuenta %r", numero_cuenta)
        return RespuestaJSONDecimal(
            SERVICIO_NO_DISPONIBLE.model_dump(), status_code=503, headers=SIN_CACHE
        )
    if estado is None:
        return RespuestaJSONDecimal(
            CUENTA_NO_ENCONTRADA.model_dump(), status_code=404, headers=SIN_CACHE
        )
    respuesta = EstadoCuenta(
        numero_cuenta=estado.numero_cuenta,
        periodo=PeriodoEstadoCuenta(
            desde=estado.periodo.desde,
            hasta=estado.periodo.hasta,
            saldo_inicial=estado.periodo.saldo_inicial,
            abonos=estado.periodo.abonos,
            cargos=estado.periodo.cargos,
            saldo_final=estado.periodo.saldo_final,
        ),
        total=estado.total,
        limite=limite,
        desplazamiento=desplazamiento,
        movimientos=[
            MovimientoCuenta(
                folio_operacion=m.folio_operacion,
                fecha_hora=m.fecha_hora,
                tipo_movimiento=m.tipo_movimiento,
                tipo_operacion=m.tipo_operacion,
                importe=m.importe,
                saldo_resultante=m.saldo_resultante,
                contraparte=m.contraparte,
                sistema_solicitante=m.sistema_solicitante,
                concepto=m.concepto,
            )
            for m in estado.movimientos
        ],
    )
    return RespuestaJSONDecimal(respuesta.model_dump(), headers=SIN_CACHE)
