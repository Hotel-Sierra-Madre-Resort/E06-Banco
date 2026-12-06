from collections.abc import Collection
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import ColumnElement, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.dominio import (
    ZONA_HORARIA,
    CuentaConsultada,
    EstatusCuenta,
    SistemaSolicitante,
    TipoCliente,
)
from app.esquemas import DOS_DECIMALES
from app.modelos import Cliente, Cuenta, Movimiento, Transaccion
from app.repositorios.transacciones import escapar_like


@dataclass(frozen=True)
class FiltrosCuentas:
    q: str | None = None
    sistema: SistemaSolicitante | None = None
    tipo_cliente: TipoCliente | None = None
    estatus: EstatusCuenta | None = None


@dataclass(frozen=True)
class CuentaResumida:
    numero_cuenta: str
    titular: str
    tipo_cliente: TipoCliente
    estatus: EstatusCuenta
    saldo: Decimal
    fecha_apertura: date
    sistema: SistemaSolicitante | None
    ultimo_movimiento: datetime | None


def condiciones_filtro_cuentas(filtros: FiltrosCuentas) -> list[ColumnElement[bool]]:
    condiciones: list[ColumnElement[bool]] = [Cuenta.visible_en_consultas.is_(True)]
    texto = (filtros.q or "").strip()
    if texto:
        patron = f"%{escapar_like(texto)}%"
        condiciones.append(
            or_(
                Cuenta.numero_cuenta.ilike(patron, escape="\\"),
                Cliente.nombre.ilike(patron, escape="\\"),
            )
        )
    if filtros.sistema is not None:
        condiciones.append(Cuenta.sistema == filtros.sistema)
    if filtros.tipo_cliente is not None:
        condiciones.append(Cliente.tipo_cliente == filtros.tipo_cliente)
    if filtros.estatus is not None:
        condiciones.append(Cuenta.estatus == filtros.estatus)
    return condiciones


class RepositorioCuentas:
    def __init__(self, sesion: AsyncSession) -> None:
        self.sesion = sesion

    async def bloquear(self, numeros: Collection[str]) -> dict[str, CuentaConsultada]:
        """Bloquea las cuentas hasta el fin de la transacción; las que no existen no aparecen."""
        # Bloquear siempre en orden de número evita deadlocks entre transferencias cruzadas.
        consulta = (
            select(Cuenta.numero_cuenta, Cuenta.estatus, Cuenta.saldo, Cliente.nombre)
            .join(Cliente, Cliente.id_cliente == Cuenta.id_cliente)
            .where(Cuenta.numero_cuenta.in_(numeros))
            .order_by(Cuenta.numero_cuenta)
            .with_for_update(of=Cuenta)
        )
        filas = await self.sesion.execute(consulta)
        return {
            fila.numero_cuenta: CuentaConsultada(
                numero_cuenta=fila.numero_cuenta,
                estatus=EstatusCuenta(fila.estatus),
                saldo=fila.saldo,
                titular=fila.nombre,
            )
            for fila in filas
        }

    async def cargar(self, numero_cuenta: str, importe: Decimal) -> Decimal:
        """Resta el importe del saldo y devuelve el saldo resultante."""
        return await self._actualizar_saldo(numero_cuenta, Cuenta.saldo - importe)

    async def abonar(self, numero_cuenta: str, importe: Decimal) -> Decimal:
        """Suma el importe al saldo y devuelve el saldo resultante."""
        return await self._actualizar_saldo(numero_cuenta, Cuenta.saldo + importe)

    async def _actualizar_saldo(
        self, numero_cuenta: str, nuevo_saldo: ColumnElement[Decimal]
    ) -> Decimal:
        return await self.sesion.scalar(
            update(Cuenta)
            .where(Cuenta.numero_cuenta == numero_cuenta)
            .values(saldo=nuevo_saldo)
            .returning(Cuenta.saldo)
        )

    async def listar(
        self, filtros: FiltrosCuentas, limite: int, desplazamiento: int
    ) -> tuple[list[CuentaResumida], int]:
        condiciones = condiciones_filtro_cuentas(filtros)
        total = await self.sesion.scalar(
            select(func.count())
            .select_from(Cuenta)
            .join(Cliente, Cliente.id_cliente == Cuenta.id_cliente)
            .where(*condiciones)
        )
        total_entero = int(total or 0)
        if total_entero == 0:
            return [], 0

        sub_ultimo = (
            select(
                Movimiento.numero_cuenta.label("numero_cuenta"),
                func.max(Transaccion.fecha_hora).label("ultimo_movimiento"),
            )
            .join(Transaccion, Transaccion.folio_operacion == Movimiento.folio_operacion)
            .group_by(Movimiento.numero_cuenta)
            .subquery()
        )
        filas = (
            await self.sesion.execute(
                select(
                    Cuenta.numero_cuenta,
                    Cliente.nombre,
                    Cliente.tipo_cliente,
                    Cuenta.estatus,
                    Cuenta.saldo,
                    Cuenta.fecha_apertura,
                    Cuenta.sistema,
                    sub_ultimo.c.ultimo_movimiento,
                )
                .join(Cliente, Cliente.id_cliente == Cuenta.id_cliente)
                .outerjoin(sub_ultimo, sub_ultimo.c.numero_cuenta == Cuenta.numero_cuenta)
                .where(*condiciones)
                .order_by(
                    Cuenta.sistema.asc().nulls_first(),
                    Cliente.tipo_cliente.asc(),
                    Cuenta.numero_cuenta.asc(),
                )
                .limit(limite)
                .offset(desplazamiento)
            )
        ).all()

        cuentas = [
            CuentaResumida(
                numero_cuenta=fila.numero_cuenta,
                titular=fila.nombre,
                tipo_cliente=TipoCliente(fila.tipo_cliente),
                estatus=EstatusCuenta(fila.estatus),
                saldo=Decimal(fila.saldo).quantize(DOS_DECIMALES),
                fecha_apertura=fila.fecha_apertura,
                sistema=SistemaSolicitante(fila.sistema) if fila.sistema is not None else None,
                ultimo_movimiento=(
                    fila.ultimo_movimiento.replace(tzinfo=ZONA_HORARIA)
                    if fila.ultimo_movimiento is not None
                    else None
                ),
            )
            for fila in filas
        ]
        return cuentas, total_entero
