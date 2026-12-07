from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import ColumnElement, Select, case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.dominio import OrigenTransaccion, TipoMovimiento, TipoOperacion
from app.modelos import Cliente, Cuenta, Movimiento, Transaccion
from app.repositorios.consultas import (
    con_zona_hermosillo,
    condiciones_rango_fecha,
    escapar_like,
    iniciar_lectura_consistente,
)
from app.repositorios.cuentas import contraparte_de, cuantizar


@dataclass(frozen=True)
class FiltrosMovimientos:
    q: str | None = None
    numero_cuenta: str | None = None
    tipo_movimiento: TipoMovimiento | None = None
    tipo_operacion: TipoOperacion | None = None
    sistema_solicitante: OrigenTransaccion | None = None
    desde: date | None = None
    hasta: date | None = None


@dataclass(frozen=True)
class MovimientoLibroDatos:
    folio_operacion: str
    fecha_hora: datetime | None
    numero_cuenta: str
    titular: str
    tipo_movimiento: TipoMovimiento
    tipo_operacion: TipoOperacion
    importe: Decimal
    saldo_resultante: Decimal
    contraparte: str | None
    sistema_solicitante: OrigenTransaccion | None
    concepto: str | None


def condiciones_filtro(filtros: FiltrosMovimientos) -> list[ColumnElement[bool]]:
    condiciones: list[ColumnElement[bool]] = [Cuenta.visible_en_consultas.is_(True)]
    texto = (filtros.q or "").strip()
    if texto:
        patron = f"%{escapar_like(texto)}%"
        condiciones.append(
            or_(
                Movimiento.folio_operacion.ilike(patron, escape="\\"),
                Movimiento.numero_cuenta.ilike(patron, escape="\\"),
                Cliente.nombre.ilike(patron, escape="\\"),
                Transaccion.concepto.ilike(patron, escape="\\"),
            )
        )
    for columna, valor in (
        (Movimiento.numero_cuenta, filtros.numero_cuenta),
        (Movimiento.tipo_movimiento, filtros.tipo_movimiento),
        (Transaccion.tipo_operacion, filtros.tipo_operacion),
        (Transaccion.sistema_solicitante, filtros.sistema_solicitante),
    ):
        if valor is not None:
            condiciones.append(columna == valor)
    condiciones.extend(
        condiciones_rango_fecha(Transaccion.fecha_hora, filtros.desde, filtros.hasta)
    )
    return condiciones


def con_cuenta_y_transaccion[T: tuple](consulta: Select[T]) -> Select[T]:
    return (
        consulta.join(Transaccion, Transaccion.folio_operacion == Movimiento.folio_operacion)
        .join(Cuenta, Cuenta.numero_cuenta == Movimiento.numero_cuenta)
        .join(Cliente, Cliente.id_cliente == Cuenta.id_cliente)
    )


class RepositorioMovimientos:
    def __init__(self, sesion: AsyncSession) -> None:
        self.sesion = sesion

    async def listar(
        self, filtros: FiltrosMovimientos, limite: int, desplazamiento: int
    ) -> tuple[list[MovimientoLibroDatos], int]:
        await iniciar_lectura_consistente(self.sesion)
        condiciones = condiciones_filtro(filtros)
        total = await self.sesion.scalar(
            con_cuenta_y_transaccion(select(func.count()).select_from(Movimiento)).where(
                *condiciones
            )
        )
        total_entero = int(total or 0)
        if total_entero == 0:
            return [], 0

        filas = (
            await self.sesion.execute(
                con_cuenta_y_transaccion(
                    select(
                        Movimiento.folio_operacion,
                        Transaccion.fecha_hora,
                        Movimiento.numero_cuenta,
                        Cliente.nombre,
                        Movimiento.tipo_movimiento,
                        Transaccion.tipo_operacion,
                        Movimiento.importe,
                        Movimiento.saldo_resultante,
                        Transaccion.cuenta_origen,
                        Transaccion.cuenta_destino,
                        Transaccion.sistema_solicitante,
                        Transaccion.concepto,
                    ).select_from(Movimiento)
                )
                .where(*condiciones)
                .order_by(
                    Transaccion.fecha_hora.desc(),
                    Movimiento.folio_operacion.desc(),
                    # Dentro de una transferencia, el cargo antes que el abono, como el comprobante.
                    case((Movimiento.tipo_movimiento == TipoMovimiento.RETIRO, 0), else_=1),
                )
                .limit(limite)
                .offset(desplazamiento)
            )
        ).all()
        return [self._armar(fila) for fila in filas], total_entero

    @staticmethod
    def _armar(fila) -> MovimientoLibroDatos:
        tipo_operacion = TipoOperacion(fila.tipo_operacion)
        return MovimientoLibroDatos(
            folio_operacion=fila.folio_operacion,
            fecha_hora=con_zona_hermosillo(fila.fecha_hora),
            numero_cuenta=fila.numero_cuenta,
            titular=fila.nombre,
            tipo_movimiento=TipoMovimiento(fila.tipo_movimiento),
            tipo_operacion=tipo_operacion,
            importe=cuantizar(fila.importe),
            saldo_resultante=cuantizar(fila.saldo_resultante),
            contraparte=contraparte_de(
                fila.numero_cuenta, tipo_operacion, fila.cuenta_origen, fila.cuenta_destino
            ),
            sistema_solicitante=(
                OrigenTransaccion(fila.sistema_solicitante)
                if fila.sistema_solicitante is not None
                else None
            ),
            concepto=fila.concepto,
        )
