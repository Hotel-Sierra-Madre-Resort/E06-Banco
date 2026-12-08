from dataclasses import asdict, dataclass
from datetime import date
from typing import Any

from sqlalchemy import ColumnElement, Row, Select, case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.dominio import OrigenTransaccion, TipoMovimiento, TipoOperacion
from app.modelos import Cliente, Cuenta, Movimiento, Transaccion
from app.repositorios.consultas import (
    COLUMNAS_MOVIMIENTO,
    MovimientoCuentaDatos,
    condiciones_rango_fecha,
    escapar_like,
    iniciar_lectura_consistente,
    movimiento_desde_fila,
)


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
class MovimientoLibroDatos(MovimientoCuentaDatos):
    numero_cuenta: str
    titular: str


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
                        *COLUMNAS_MOVIMIENTO, Movimiento.numero_cuenta, Cliente.nombre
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
    def _armar(fila: Row[Any]) -> MovimientoLibroDatos:
        movimiento = movimiento_desde_fila(fila, fila.numero_cuenta)
        return MovimientoLibroDatos(
            **asdict(movimiento), numero_cuenta=fila.numero_cuenta, titular=fila.nombre
        )
