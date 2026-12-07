from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from typing import Annotated, Any, Literal

import simplejson
from fastapi.responses import JSONResponse
from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    PlainSerializer,
    StringConstraints,
    WithJsonSchema,
)

from app.dominio import (
    DOS_DECIMALES,
    PATRON_FOLIO_OPERACION,
    ZONA_HORARIA,
    CodigoRechazo,
    Estatus,
    EstatusCuenta,
    OrigenTransaccion,
    SistemaSolicitante,
    TipoCliente,
    TipoMovimiento,
    TipoOperacion,
)
from app.modelos import Movimiento, Transaccion
from app.servicios.reglas import LIMITE_IMPORTE, PATRON_CUENTA, PATRON_FOLIO, es_almacenable

NumeroCuenta = Annotated[
    str, Field(pattern=f"^{PATRON_CUENTA.pattern}$", min_length=10, max_length=10)
]
FechaHora = Annotated[
    datetime,
    PlainSerializer(lambda v: v.isoformat(), return_type=str),
    WithJsonSchema({"type": "string", "format": "date-time"}),
]
FechaCalendario = Annotated[
    date,
    PlainSerializer(lambda v: v.isoformat(), return_type=str),
    WithJsonSchema({"type": "string", "format": "date"}),
]
ImporteJSON = Annotated[Decimal, WithJsonSchema({"type": "number", "format": "double"})]


def serializar_json_decimal(contenido: Any) -> bytes:
    """Serializa Decimal como número JSON exacto en UTF-8 sin pasar por float."""
    return simplejson.dumps(contenido, use_decimal=True, ensure_ascii=False).encode("utf-8")


class RespuestaJSONDecimal(JSONResponse):
    """Escribe los Decimal como números JSON sin pasar por float (16650.00, no "16650.00")."""

    def render(self, content: Any) -> bytes:
        return serializar_json_decimal(content)


class SolTransf(BaseModel):
    """Solo documenta el cuerpo: el endpoint lo lee crudo para responder R06 y no 422."""

    folio_solicitud: str = Field(max_length=20, pattern=f"^{PATRON_FOLIO.pattern}$")
    sistema_solicitante: Annotated[
        SistemaSolicitante, WithJsonSchema({"type": "string", "enum": list(SistemaSolicitante)})
    ]
    fecha_hora: FechaHora
    cuenta_origen: NumeroCuenta
    cuenta_destino: NumeroCuenta | None = None
    titular_origen: str = Field(max_length=120)
    importe: Annotated[
        Decimal, WithJsonSchema({"type": "number", "format": "double", "multipleOf": 0.01})
    ]
    # El endpoint acepta null, pero el contrato publica concepto como texto opcional, no nulable.
    concepto: str = Field(default=None, max_length=100)


EJEMPLOS_SOLTRANSF = {
    "transferencia": {
        "summary": "Pago de anticipo de reservación (RES)",
        "value": {
            "folio_solicitud": "RES-2026-000001",
            "sistema_solicitante": "RES",
            "fecha_hora": "2026-11-15T09:04:12-07:00",
            "cuenta_origen": "3514126802",
            "cuenta_destino": "8103021410",
            "titular_origen": "Mariana Salcido Ruiz",
            "importe": 16650.00,
            "concepto": "Pago reservación SMR-2026-00142",
        },
    },
    "fondos_insuficientes": {
        "summary": "Cuenta origen sin saldo suficiente (RES)",
        "value": {
            "folio_solicitud": "RES-2026-000002",
            "sistema_solicitante": "RES",
            "fecha_hora": "2026-11-17T10:41:03-07:00",
            "cuenta_origen": "7448067658",
            "cuenta_destino": "8103021410",
            "titular_origen": "Luis Fernando Arce Molina",
            "importe": 3800.00,
            "concepto": "Pago reservación SMR-2026-00151",
        },
    },
}

CUERPO_SOLTRANSF = {
    "requestBody": {
        "required": True,
        "content": {
            "application/json": {
                "schema": SolTransf.model_json_schema(),
                "examples": EJEMPLOS_SOLTRANSF,
            }
        },
    }
}


def campos_comprobante(transaccion: Transaccion) -> dict[str, Any]:
    return {
        "folio_operacion": transaccion.folio_operacion,
        "folio_solicitud": transaccion.folio_solicitud,
        "fecha_hora": transaccion.fecha_hora.replace(tzinfo=ZONA_HORARIA),
        "tipo_operacion": transaccion.tipo_operacion,
        "cuenta_origen": transaccion.cuenta_origen,
        "cuenta_destino": transaccion.cuenta_destino,
        "importe": transaccion.importe,
        "estatus": transaccion.estatus,
        "codigo_rechazo": transaccion.codigo_rechazo,
    }


class EdoTransf(BaseModel):
    folio_operacion: str = Field(pattern=PATRON_FOLIO_OPERACION)
    folio_solicitud: str | None = Field(max_length=20)
    fecha_hora: FechaHora
    tipo_operacion: TipoOperacion
    cuenta_origen: NumeroCuenta | None
    cuenta_destino: NumeroCuenta | None
    importe: ImporteJSON | None
    estatus: Estatus
    codigo_rechazo: CodigoRechazo | None

    @classmethod
    def desde_transaccion(cls, transaccion: Transaccion) -> EdoTransf:
        return cls(**campos_comprobante(transaccion))


class ResumenTransaccion(EdoTransf):
    sistema_solicitante: OrigenTransaccion | None
    concepto: str | None

    @classmethod
    def desde_transaccion(cls, transaccion: Transaccion) -> ResumenTransaccion:
        return cls(
            **campos_comprobante(transaccion),
            sistema_solicitante=transaccion.sistema_solicitante,
            concepto=transaccion.concepto,
        )


class ListadoTransacciones(BaseModel):
    total: int
    limite: int
    desplazamiento: int
    transacciones: list[ResumenTransaccion]


class DetalleMovimiento(BaseModel):
    tipo_movimiento: TipoMovimiento
    numero_cuenta: NumeroCuenta
    importe: ImporteJSON
    saldo_resultante: ImporteJSON

    @classmethod
    def desde_movimiento(cls, movimiento: Movimiento) -> DetalleMovimiento:
        return cls(
            tipo_movimiento=movimiento.tipo_movimiento,
            numero_cuenta=movimiento.numero_cuenta,
            importe=movimiento.importe,
            saldo_resultante=movimiento.saldo_resultante,
        )


class DetalleTransaccion(ResumenTransaccion):
    titular_origen: str | None
    motivo_rechazo: str | None
    fecha_hora_solicitud: FechaHora | None
    movimientos: list[DetalleMovimiento]

    @classmethod
    def desde_detalle(
        cls,
        transaccion: Transaccion,
        titular_origen: str | None,
        motivo_rechazo: str | None,
        movimientos: list[Movimiento],
    ) -> DetalleTransaccion:
        solicitud = (
            transaccion.fecha_hora_solicitud.replace(tzinfo=ZONA_HORARIA)
            if transaccion.fecha_hora_solicitud is not None
            else None
        )
        return cls(
            **campos_comprobante(transaccion),
            sistema_solicitante=transaccion.sistema_solicitante,
            concepto=transaccion.concepto,
            titular_origen=titular_origen,
            motivo_rechazo=motivo_rechazo,
            fecha_hora_solicitud=solicitud,
            movimientos=[DetalleMovimiento.desde_movimiento(m) for m in movimientos],
        )


class TipoAjuste(StrEnum):
    DEPOSITO = "DEPOSITO"
    RETIRO = "RETIRO"


def a_centavos(importe: Decimal) -> Decimal:
    """Un JSON 500 o 500.0 se guarda y se responde como 500.00, igual que en la BD."""
    return importe.quantize(DOS_DECIMALES)


def exigir_almacenable(texto: str) -> str:
    if not es_almacenable(texto):
        raise ValueError("El concepto contiene caracteres no admitidos")
    return texto


class SolicitudAjuste(BaseModel):
    """Depósito o retiro que el Banco aplica desde su ventanilla."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "examples": [
                {
                    "numero_cuenta": "7044102836",
                    "tipo": "DEPOSITO",
                    "importe": 5000.00,
                    "concepto": "Recarga de fondos para pruebas",
                }
            ]
        },
    )

    numero_cuenta: NumeroCuenta
    tipo: TipoAjuste
    importe: Annotated[
        Decimal,
        Field(gt=0, lt=LIMITE_IMPORTE, decimal_places=2, allow_inf_nan=False),
        AfterValidator(a_centavos),
        WithJsonSchema({"type": "number", "format": "double", "exclusiveMinimum": 0}),
    ]
    concepto: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=100),
        AfterValidator(exigir_almacenable),
    ]


class EstadoSalud(BaseModel):
    estatus: Literal["ok"]
    base_de_datos: Literal["ok"]


class TotalesResumen(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    total: int
    aprobadas: int
    rechazadas: int
    importe_aprobado: ImporteJSON
    ultima_actividad: FechaHora | None


class ResumenPorSistema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    sistema_solicitante: OrigenTransaccion | None
    total: int
    aprobadas: int
    rechazadas: int
    importe_aprobado: ImporteJSON
    codigo_rechazo_frecuente: CodigoRechazo | None
    ultima_actividad: FechaHora | None


class ResumenPorCodigo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    codigo_rechazo: CodigoRechazo
    motivo: str
    total: int


class ResumenPorTipo(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    tipo_operacion: TipoOperacion
    total: int
    aprobadas: int


class ActividadDiaria(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    fecha: FechaCalendario
    aprobadas: int
    rechazadas: int


class ResumenOperacion(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    desde: FechaCalendario | None
    hasta: FechaCalendario | None
    totales: TotalesResumen
    por_sistema: list[ResumenPorSistema]
    por_codigo: list[ResumenPorCodigo]
    por_tipo: list[ResumenPorTipo]
    por_dia: list[ActividadDiaria]


class ResumenCuenta(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    numero_cuenta: NumeroCuenta
    titular: str
    tipo_cliente: TipoCliente
    estatus: EstatusCuenta
    saldo: ImporteJSON
    fecha_apertura: FechaCalendario
    sistema: SistemaSolicitante | None
    ultimo_movimiento: FechaHora | None


class ListadoCuentas(BaseModel):
    total: int
    limite: int
    desplazamiento: int
    cuentas: list[ResumenCuenta]


class DetalleCuenta(ResumenCuenta):
    transacciones_rechazadas: int


class PeriodoEstadoCuenta(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    desde: FechaCalendario | None
    hasta: FechaCalendario | None
    saldo_inicial: ImporteJSON
    abonos: ImporteJSON
    cargos: ImporteJSON
    saldo_final: ImporteJSON


class MovimientoCuenta(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    folio_operacion: str = Field(pattern=PATRON_FOLIO_OPERACION)
    fecha_hora: FechaHora
    tipo_movimiento: TipoMovimiento
    tipo_operacion: TipoOperacion
    importe: ImporteJSON
    saldo_resultante: ImporteJSON
    contraparte: NumeroCuenta | None
    sistema_solicitante: OrigenTransaccion | None
    concepto: str | None


class MovimientoLibro(MovimientoCuenta):
    numero_cuenta: NumeroCuenta
    titular: str


class ListadoMovimientos(BaseModel):
    total: int
    limite: int
    desplazamiento: int
    movimientos: list[MovimientoLibro]


class EstadoCuenta(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    numero_cuenta: NumeroCuenta
    periodo: PeriodoEstadoCuenta
    total: int
    limite: int
    desplazamiento: int
    movimientos: list[MovimientoCuenta]


class Error(BaseModel):
    error: str
    mensaje: str


CUENTA_NO_ENCONTRADA = Error(
    error="CUENTA_NO_ENCONTRADA",
    mensaje="No existe una cuenta con el número indicado.",
)
SERVICIO_NO_DISPONIBLE = Error(
    error="SERVICIO_NO_DISPONIBLE",
    mensaje="El servicio no está disponible; intente de nuevo más tarde.",
)
