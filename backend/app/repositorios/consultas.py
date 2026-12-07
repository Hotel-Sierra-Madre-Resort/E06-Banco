from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy import ColumnElement, Row, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.dominio import (
    DOS_DECIMALES,
    ZONA_HORARIA,
    OrigenTransaccion,
    TipoMovimiento,
    TipoOperacion,
)
from app.modelos import Movimiento, Transaccion

COLUMNAS_MOVIMIENTO = (
    Movimiento.folio_operacion,
    Transaccion.fecha_hora,
    Movimiento.tipo_movimiento,
    Transaccion.tipo_operacion,
    Movimiento.importe,
    Movimiento.saldo_resultante,
    Transaccion.cuenta_origen,
    Transaccion.cuenta_destino,
    Transaccion.sistema_solicitante,
    Transaccion.concepto,
)


@dataclass(frozen=True)
class MovimientoCuentaDatos:
    folio_operacion: str
    fecha_hora: datetime
    tipo_movimiento: TipoMovimiento
    tipo_operacion: TipoOperacion
    importe: Decimal
    saldo_resultante: Decimal
    contraparte: str | None
    sistema_solicitante: OrigenTransaccion | None
    concepto: str | None


def escapar_like(texto: str) -> str:
    return texto.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def condiciones_rango_fecha(
    columna: ColumnElement[datetime], desde: date | None, hasta: date | None
) -> list[ColumnElement[bool]]:
    condiciones: list[ColumnElement[bool]] = []
    if desde is not None:
        condiciones.append(columna >= datetime.combine(desde, time.min))
    # Hasta date.max no hay día siguiente que sumar, y tampoco nada que excluir.
    if hasta is not None and hasta < date.max:
        condiciones.append(columna < datetime.combine(hasta + timedelta(days=1), time.min))
    return condiciones


def cuantizar(valor: Decimal) -> Decimal:
    return Decimal(valor).quantize(DOS_DECIMALES)


def contraparte_de(
    numero_cuenta: str,
    tipo_operacion: TipoOperacion,
    origen: str | None,
    destino: str | None,
) -> str | None:
    if tipo_operacion != TipoOperacion.TRANSFERENCIA:
        return None
    return destino if origen == numero_cuenta else origen


def origen_de(sistema_solicitante: str | None) -> OrigenTransaccion | None:
    return OrigenTransaccion(sistema_solicitante) if sistema_solicitante is not None else None


def movimiento_desde_fila(fila: Row[Any], numero_cuenta: str) -> MovimientoCuentaDatos:
    """Arma un movimiento leído con COLUMNAS_MOVIMIENTO, visto desde numero_cuenta."""
    tipo_operacion = TipoOperacion(fila.tipo_operacion)
    return MovimientoCuentaDatos(
        folio_operacion=fila.folio_operacion,
        fecha_hora=fila.fecha_hora.replace(tzinfo=ZONA_HORARIA),
        tipo_movimiento=TipoMovimiento(fila.tipo_movimiento),
        tipo_operacion=tipo_operacion,
        importe=cuantizar(fila.importe),
        saldo_resultante=cuantizar(fila.saldo_resultante),
        contraparte=contraparte_de(
            numero_cuenta, tipo_operacion, fila.cuenta_origen, fila.cuenta_destino
        ),
        sistema_solicitante=origen_de(fila.sistema_solicitante),
        concepto=fila.concepto,
    )


def con_zona_hermosillo(fecha_hora: datetime | None) -> datetime | None:
    return fecha_hora.replace(tzinfo=ZONA_HORARIA) if fecha_hora is not None else None


async def iniciar_lectura_consistente(sesion: AsyncSession) -> None:
    # Fija un snapshot único para lecturas multi-consulta sin bloquear escrituras concurrentes.
    await sesion.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY"))
