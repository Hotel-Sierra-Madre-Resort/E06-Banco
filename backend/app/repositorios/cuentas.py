import re
from collections.abc import Collection
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import ColumnElement, case, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.dominio import (
    ZONA_HORARIA,
    CuentaConsultada,
    Estatus,
    EstatusCuenta,
    SistemaSolicitante,
    TipoCliente,
    TipoMovimiento,
    TipoOperacion,
)
from app.esquemas import DOS_DECIMALES
from app.modelos import Cliente, Cuenta, Movimiento, Transaccion
from app.repositorios.transacciones import escapar_like
from app.servicios.reglas import PATRON_CUENTA

CUENTA_RE = re.compile(f"^{PATRON_CUENTA.pattern}$")
CERO = Decimal("0.00")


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


@dataclass(frozen=True)
class CuentaDetallada(CuentaResumida):
    transacciones_rechazadas: int


@dataclass(frozen=True)
class MovimientoCuentaDatos:
    folio_operacion: str
    fecha_hora: datetime
    tipo_movimiento: TipoMovimiento
    tipo_operacion: TipoOperacion
    importe: Decimal
    saldo_resultante: Decimal
    contraparte: str | None
    sistema_solicitante: SistemaSolicitante | None
    concepto: str | None


@dataclass(frozen=True)
class PeriodoCuentaDatos:
    desde: date | None
    hasta: date | None
    saldo_inicial: Decimal
    abonos: Decimal
    cargos: Decimal
    saldo_final: Decimal


@dataclass(frozen=True)
class EstadoCuentaDatos:
    numero_cuenta: str
    periodo: PeriodoCuentaDatos
    total: int
    movimientos: list[MovimientoCuentaDatos]


def suma_por_tipo_movimiento(tipo: TipoMovimiento) -> ColumnElement[Decimal]:
    return func.coalesce(
        func.sum(
            case(
                (Movimiento.tipo_movimiento == tipo, Movimiento.importe),
                else_=CERO,
            )
        ),
        CERO,
    )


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

    async def obtener_detalle(self, numero_cuenta: str) -> CuentaDetallada | None:
        if not CUENTA_RE.fullmatch(numero_cuenta):
            return None

        fila = (
            await self.sesion.execute(
                select(
                    Cuenta.numero_cuenta,
                    Cliente.nombre,
                    Cliente.tipo_cliente,
                    Cuenta.estatus,
                    Cuenta.saldo,
                    Cuenta.fecha_apertura,
                    Cuenta.sistema,
                )
                .join(Cliente, Cliente.id_cliente == Cuenta.id_cliente)
                .where(
                    Cuenta.numero_cuenta == numero_cuenta,
                    Cuenta.visible_en_consultas.is_(True),
                )
            )
        ).one_or_none()
        if fila is None:
            return None

        ultimo = await self.sesion.scalar(
            select(func.max(Transaccion.fecha_hora))
            .select_from(Movimiento)
            .join(Transaccion, Transaccion.folio_operacion == Movimiento.folio_operacion)
            .where(Movimiento.numero_cuenta == numero_cuenta)
        )
        rechazadas = await self.sesion.scalar(
            select(func.count())
            .select_from(Transaccion)
            .where(
                Transaccion.estatus == Estatus.RECHAZADA,
                or_(
                    Transaccion.cuenta_origen == numero_cuenta,
                    Transaccion.cuenta_destino == numero_cuenta,
                ),
            )
        )

        return CuentaDetallada(
            numero_cuenta=fila.numero_cuenta,
            titular=fila.nombre,
            tipo_cliente=TipoCliente(fila.tipo_cliente),
            estatus=EstatusCuenta(fila.estatus),
            saldo=Decimal(fila.saldo).quantize(DOS_DECIMALES),
            fecha_apertura=fila.fecha_apertura,
            sistema=SistemaSolicitante(fila.sistema) if fila.sistema is not None else None,
            ultimo_movimiento=ultimo.replace(tzinfo=ZONA_HORARIA) if ultimo is not None else None,
            transacciones_rechazadas=int(rechazadas or 0),
        )

    async def listar_movimientos(
        self,
        numero_cuenta: str,
        desde: date | None,
        hasta: date | None,
        limite: int,
        desplazamiento: int,
    ) -> EstadoCuentaDatos | None:
        if not CUENTA_RE.fullmatch(numero_cuenta):
            return None

        saldo_actual = await self.sesion.scalar(
            select(Cuenta.saldo).where(
                Cuenta.numero_cuenta == numero_cuenta,
                Cuenta.visible_en_consultas.is_(True),
            )
        )
        if saldo_actual is None:
            return None

        condiciones_rango: list[ColumnElement[bool]] = [Movimiento.numero_cuenta == numero_cuenta]
        if desde is not None:
            condiciones_rango.append(Transaccion.fecha_hora >= datetime.combine(desde, time.min))
        if hasta is not None and hasta < date.max:
            condiciones_rango.append(
                Transaccion.fecha_hora < datetime.combine(hasta + timedelta(days=1), time.min)
            )

        resumen_rango = (
            await self.sesion.execute(
                select(
                    func.count().label("total"),
                    suma_por_tipo_movimiento(TipoMovimiento.DEPOSITO).label("abonos"),
                    suma_por_tipo_movimiento(TipoMovimiento.RETIRO).label("cargos"),
                )
                .select_from(Movimiento)
                .join(Transaccion, Transaccion.folio_operacion == Movimiento.folio_operacion)
                .where(*condiciones_rango)
            )
        ).one()

        total_entero = int(resumen_rango.total or 0)
        abonos = Decimal(resumen_rango.abonos).quantize(DOS_DECIMALES)
        cargos = Decimal(resumen_rango.cargos).quantize(DOS_DECIMALES)

        abonos_posteriores = CERO
        cargos_posteriores = CERO
        if hasta is not None and hasta < date.max:
            limite_posterior = datetime.combine(hasta + timedelta(days=1), time.min)
            posterior = (
                await self.sesion.execute(
                    select(
                        suma_por_tipo_movimiento(TipoMovimiento.DEPOSITO).label("abonos"),
                        suma_por_tipo_movimiento(TipoMovimiento.RETIRO).label("cargos"),
                    )
                    .select_from(Movimiento)
                    .join(Transaccion, Transaccion.folio_operacion == Movimiento.folio_operacion)
                    .where(
                        Movimiento.numero_cuenta == numero_cuenta,
                        Transaccion.fecha_hora >= limite_posterior,
                    )
                )
            ).one()
            abonos_posteriores = Decimal(posterior.abonos).quantize(DOS_DECIMALES)
            cargos_posteriores = Decimal(posterior.cargos).quantize(DOS_DECIMALES)

        saldo_final = (Decimal(saldo_actual) - abonos_posteriores + cargos_posteriores).quantize(
            DOS_DECIMALES
        )
        saldo_inicial = (saldo_final - abonos + cargos).quantize(DOS_DECIMALES)

        movimientos: list[MovimientoCuentaDatos] = []
        if total_entero > 0:
            filas = (
                await self.sesion.execute(
                    select(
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
                    .join(Transaccion, Transaccion.folio_operacion == Movimiento.folio_operacion)
                    .where(*condiciones_rango)
                    .order_by(Transaccion.fecha_hora.desc(), Movimiento.folio_operacion.desc())
                    .limit(limite)
                    .offset(desplazamiento)
                )
            ).all()

            for fila in filas:
                tipo_op = TipoOperacion(fila.tipo_operacion)
                contraparte: str | None = None
                if tipo_op == TipoOperacion.TRANSFERENCIA:
                    contraparte = (
                        fila.cuenta_destino
                        if fila.cuenta_origen == numero_cuenta
                        else fila.cuenta_origen
                    )
                movimientos.append(
                    MovimientoCuentaDatos(
                        folio_operacion=fila.folio_operacion,
                        fecha_hora=fila.fecha_hora.replace(tzinfo=ZONA_HORARIA),
                        tipo_movimiento=TipoMovimiento(fila.tipo_movimiento),
                        tipo_operacion=tipo_op,
                        importe=Decimal(fila.importe).quantize(DOS_DECIMALES),
                        saldo_resultante=Decimal(fila.saldo_resultante).quantize(DOS_DECIMALES),
                        contraparte=contraparte,
                        sistema_solicitante=(
                            SistemaSolicitante(fila.sistema_solicitante)
                            if fila.sistema_solicitante is not None
                            else None
                        ),
                        concepto=fila.concepto,
                    )
                )

        return EstadoCuentaDatos(
            numero_cuenta=numero_cuenta,
            periodo=PeriodoCuentaDatos(
                desde=desde,
                hasta=hasta,
                saldo_inicial=saldo_inicial,
                abonos=abonos,
                cargos=cargos,
                saldo_final=saldo_final,
            ),
            total=total_entero,
            movimientos=movimientos,
        )
