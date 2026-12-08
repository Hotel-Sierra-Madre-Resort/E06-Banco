import logging
from typing import Annotated

from fastapi import APIRouter, Depends, Request

from app.api.autorizacion import exigir_clave_ventanilla
from app.api.cabeceras import SIN_CACHE
from app.api.dependencias import obtener_procesador
from app.dominio import TipoOperacion
from app.esquemas import (
    CUENTA_NO_ENCONTRADA,
    SERVICIO_NO_DISPONIBLE,
    DetalleTransaccion,
    Error,
    RespuestaJSONDecimal,
    SolicitudAjuste,
)
from app.servicios.procesador import AjusteDelBanco, CuentaNoEncontrada, ProcesadorTransacciones

router = APIRouter(prefix="/api/ajustes", tags=["Ventanilla del Banco"])

logger = logging.getLogger(__name__)


@router.post(
    "",
    status_code=201,
    response_class=RespuestaJSONDecimal,
    summary="Depositar o retirar fondos desde la ventanilla del Banco",
    operation_id="registrarAjuste",
    dependencies=[Depends(exigir_clave_ventanilla)],
    responses={
        201: {
            "model": DetalleTransaccion,
            "description": "Ajuste registrado: APROBADA, o RECHAZADA con R01, R03 o R05.",
        },
        401: {"model": Error, "description": "Falta la clave de la ventanilla o no es válida."},
        404: {"model": Error, "description": "La cuenta no existe; no se registra nada."},
        429: {
            "model": Error,
            "description": "Se superó el límite de intentos por IP; lo responde el proxy.",
        },
        503: {
            "model": Error,
            "description": "La ventanilla no está habilitada o la base de datos no responde.",
        },
    },
)
async def registrar_ajuste(
    request: Request,
    solicitud: SolicitudAjuste,
    procesador: Annotated[ProcesadorTransacciones, Depends(obtener_procesador)],
) -> RespuestaJSONDecimal:
    ajuste = AjusteDelBanco(
        numero_cuenta=solicitud.numero_cuenta,
        tipo_operacion=TipoOperacion(solicitud.tipo),
        importe=solicitud.importe,
        concepto=solicitud.concepto,
    )
    try:
        detalle = await procesador.procesar_ajuste(ajuste)
    except CuentaNoEncontrada:
        return RespuestaJSONDecimal(
            CUENTA_NO_ENCONTRADA.model_dump(), status_code=404, headers=SIN_CACHE
        )
    except Exception:
        logger.exception("No se pudo registrar el ajuste del Banco, ni siquiera como R05")
        return RespuestaJSONDecimal(
            SERVICIO_NO_DISPONIBLE.model_dump(), status_code=503, headers=SIN_CACHE
        )
    comprobante = DetalleTransaccion.desde_detalle(
        detalle.transaccion, detalle.titular_origen, detalle.motivo_rechazo, detalle.movimientos
    )
    cliente_ip = request.client.host if request.client else "desconocida"
    logger.info(
        "Ajuste de ventanilla %s (%s) cuenta=%s tipo=%s estatus=%s rechazo=%s ip=%s",
        comprobante.folio_operacion,
        comprobante.folio_solicitud,
        comprobante.cuenta_origen,
        comprobante.tipo_operacion,
        comprobante.estatus,
        comprobante.codigo_rechazo,
        cliente_ip,
    )
    return RespuestaJSONDecimal(comprobante.model_dump(), status_code=201, headers=SIN_CACHE)
