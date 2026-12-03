import json
import logging
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request
from fastapi.exceptions import RequestValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.cabeceras import SIN_CACHE
from app.bd import obtener_sesion
from app.dominio import CodigoRechazo, Estatus, SistemaSolicitante, TipoOperacion
from app.esquemas import (
    CUERPO_SOLTRANSF,
    SERVICIO_NO_DISPONIBLE,
    DetalleTransaccion,
    EdoTransf,
    Error,
    ListadoTransacciones,
    RespuestaJSONDecimal,
    ResumenTransaccion,
)
from app.repositorios.cuentas import RepositorioCuentas
from app.repositorios.transacciones import FiltrosTransacciones, RepositorioTransacciones
from app.servicios.notificacion_gee import NotificadorGEE, debe_notificar_gee
from app.servicios.procesador import ProcesadorTransacciones
from app.servicios.reglas import validar_solicitud

router = APIRouter(prefix="/api/transacciones", tags=["Transacciones"])

logger = logging.getLogger(__name__)

JSON_INVALIDO = Error(
    error="JSON_INVALIDO", mensaje="El cuerpo de la solicitud no es un objeto JSON válido."
)
TRANSACCION_NO_ENCONTRADA = Error(
    error="TRANSACCION_NO_ENCONTRADA",
    mensaje="No existe una transacción con el folio indicado.",
)


def obtener_procesador(
    sesion: Annotated[AsyncSession, Depends(obtener_sesion)],
) -> ProcesadorTransacciones:
    return ProcesadorTransacciones(
        sesion, RepositorioCuentas(sesion), RepositorioTransacciones(sesion)
    )


def obtener_repositorio_transacciones(
    sesion: Annotated[AsyncSession, Depends(obtener_sesion)],
) -> RepositorioTransacciones:
    return RepositorioTransacciones(sesion)


@dataclass(frozen=True)
class RangoFechas:
    desde: date | None
    hasta: date | None


def validar_rango_fechas(desde: date | None = None, hasta: date | None = None) -> RangoFechas:
    if desde is not None and hasta is not None and desde > hasta:
        raise RequestValidationError(
            [
                {
                    "type": "value_error",
                    "loc": ("query", "desde"),
                    "msg": "La fecha 'desde' no puede ser posterior a 'hasta'.",
                    "input": str(desde),
                }
            ]
        )
    return RangoFechas(desde, hasta)


def obtener_notificador_gee(request: Request) -> NotificadorGEE | None:
    return request.app.state.notificador_gee


def decimal_o_texto(numero: str) -> Decimal | str:
    # Un exponente fuera del rango de Decimal no es un importe válido: se deja como texto y da R06.
    try:
        return Decimal(numero)
    except InvalidOperation:
        return numero


def leer_objeto_json(cuerpo: bytes) -> dict[str, object] | None:
    try:
        datos = json.loads(cuerpo, parse_float=decimal_o_texto)
    except ValueError, RecursionError:
        return None
    return datos if isinstance(datos, dict) else None


@router.post(
    "",
    response_class=RespuestaJSONDecimal,
    summary="Procesar una transacción (SolTransf 8 → EdoTransf 9)",
    operation_id="procesarTransaccion",
    openapi_extra=CUERPO_SOLTRANSF,
    responses={
        200: {
            "model": EdoTransf,
            "description": "Transacción registrada: APROBADA, o RECHAZADA con su código R01–R06.",
        },
        400: {
            "model": Error,
            "description": "El cuerpo no es un objeto JSON válido; no se registra nada.",
        },
        429: {
            "model": Error,
            "description": "Se superó el límite de solicitudes por IP; lo responde el proxy.",
        },
        503: {
            "model": Error,
            "description": "La base de datos no está disponible ni para registrar la R05.",
        },
    },
)
async def procesar_transaccion(
    request: Request,
    tareas: BackgroundTasks,
    procesador: Annotated[ProcesadorTransacciones, Depends(obtener_procesador)],
    notificador_gee: Annotated[NotificadorGEE | None, Depends(obtener_notificador_gee)],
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

    comprobante = EdoTransf.desde_transaccion(transaccion)
    if notificador_gee is not None and debe_notificar_gee(comprobante.folio_solicitud):
        tareas.add_task(notificador_gee.notificar, comprobante)
    return RespuestaJSONDecimal(comprobante.model_dump())


@router.get(
    "",
    response_class=RespuestaJSONDecimal,
    response_model=ListadoTransacciones,
    summary="Listar transacciones con filtros y paginación",
    operation_id="listarTransacciones",
    responses={
        503: {
            "model": Error,
            "description": "La base de datos no está disponible.",
        }
    },
)
async def listar_transacciones(
    repositorio: Annotated[RepositorioTransacciones, Depends(obtener_repositorio_transacciones)],
    rango: Annotated[RangoFechas, Depends(validar_rango_fechas)],
    q: Annotated[str | None, Query(max_length=120, pattern=r"^[^\x00]*$")] = None,
    estatus: Estatus | None = None,
    tipo_operacion: TipoOperacion | None = None,
    sistema_solicitante: SistemaSolicitante | None = None,
    codigo_rechazo: CodigoRechazo | None = None,
    limite: Annotated[int, Query(ge=1, le=500)] = 100,
    desplazamiento: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
) -> RespuestaJSONDecimal:
    filtros = FiltrosTransacciones(
        q=q,
        estatus=estatus,
        tipo_operacion=tipo_operacion,
        sistema_solicitante=sistema_solicitante,
        codigo_rechazo=codigo_rechazo,
        desde=rango.desde,
        hasta=rango.hasta,
    )
    try:
        filas, total = await repositorio.listar(filtros, limite, desplazamiento)
    except Exception:
        logger.exception("No se pudo consultar el listado de transacciones")
        return RespuestaJSONDecimal(
            SERVICIO_NO_DISPONIBLE.model_dump(), status_code=503, headers=SIN_CACHE
        )
    respuesta = ListadoTransacciones(
        total=total,
        limite=limite,
        desplazamiento=desplazamiento,
        transacciones=[ResumenTransaccion.desde_transaccion(fila) for fila in filas],
    )
    return RespuestaJSONDecimal(respuesta.model_dump(), headers=SIN_CACHE)


@router.get(
    "/{folio_operacion}",
    response_class=RespuestaJSONDecimal,
    response_model=DetalleTransaccion,
    summary="Consultar detalle de una transacción",
    operation_id="obtenerTransaccion",
    responses={
        404: {
            "model": Error,
            "description": "No existe una transacción con ese folio.",
        },
        503: {
            "model": Error,
            "description": "La base de datos no está disponible.",
        },
    },
)
async def obtener_transaccion(
    folio_operacion: str,
    repositorio: Annotated[RepositorioTransacciones, Depends(obtener_repositorio_transacciones)],
) -> RespuestaJSONDecimal:
    try:
        detalle = await repositorio.obtener_detalle(folio_operacion)
    except Exception:
        logger.exception("No se pudo consultar el detalle de %r", folio_operacion)
        return RespuestaJSONDecimal(
            SERVICIO_NO_DISPONIBLE.model_dump(), status_code=503, headers=SIN_CACHE
        )
    if detalle is None:
        return RespuestaJSONDecimal(
            TRANSACCION_NO_ENCONTRADA.model_dump(), status_code=404, headers=SIN_CACHE
        )
    return RespuestaJSONDecimal(
        DetalleTransaccion.desde_detalle(
            detalle.transaccion,
            detalle.titular_origen,
            detalle.motivo_rechazo,
            detalle.movimientos,
        ).model_dump(),
        headers=SIN_CACHE,
    )
