from datetime import datetime
from decimal import Decimal
from typing import Any

import simplejson
from fastapi.responses import JSONResponse
from pydantic import BaseModel, field_serializer

from app.dominio import ZONA_HORARIA, CodigoRechazo, Estatus, TipoOperacion
from app.modelos import Transaccion


class RespuestaJSONDecimal(JSONResponse):
    """Escribe los Decimal como números JSON sin pasar por float (16650.00, no "16650.00")."""

    def render(self, content: Any) -> bytes:
        return simplejson.dumps(content, use_decimal=True, ensure_ascii=False).encode("utf-8")


class EdoTransf(BaseModel):
    folio_operacion: str
    folio_solicitud: str | None
    fecha_hora: datetime
    tipo_operacion: TipoOperacion
    cuenta_origen: str | None
    cuenta_destino: str | None
    importe: Decimal | None
    estatus: Estatus
    codigo_rechazo: CodigoRechazo | None

    @field_serializer("fecha_hora")
    def en_iso_8601(self, fecha_hora: datetime) -> str:
        return fecha_hora.isoformat()

    @classmethod
    def desde_transaccion(cls, transaccion: Transaccion) -> EdoTransf:
        return cls(
            folio_operacion=transaccion.folio_operacion,
            folio_solicitud=transaccion.folio_solicitud,
            fecha_hora=transaccion.fecha_hora.replace(tzinfo=ZONA_HORARIA),
            tipo_operacion=transaccion.tipo_operacion,
            cuenta_origen=transaccion.cuenta_origen,
            cuenta_destino=transaccion.cuenta_destino,
            importe=transaccion.importe,
            estatus=transaccion.estatus,
            codigo_rechazo=transaccion.codigo_rechazo,
        )


class Error(BaseModel):
    error: str
    mensaje: str
