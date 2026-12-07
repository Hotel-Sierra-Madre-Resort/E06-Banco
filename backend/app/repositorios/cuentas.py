import re
from collections.abc import Collection
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import ColumnElement, case, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.dominio import (
    CERO,
    DOS_DECIMALES,
    CuentaConsultada,
    Estatus,
    EstatusCuenta,
    OrigenTransaccion,
    SistemaSolicitante,
    TipoCliente,
    TipoMovimiento,
    TipoOperacion,
)
from app.modelos import Cliente, Cuenta, Movimiento, Transaccion
from app.repositorios.consultas import (
    con_zona_hermosillo,
    condiciones_rango_fecha,
    escapar_like,
    iniciar_lectura_consistente,
)
from app.servicios.reglas import PATRON_CUENTA

CUENTA_RE = re.compile(f"^{PATRON_CUENTA.pattern}$")
COLUMNAS_CUENTA = (
    Cuenta.numero_cuenta,
    Cliente.nombre,
    Cliente.tipo_cliente,
    Cuenta.estatus,
    Cuenta.saldo,
    Cuenta.fecha_apertura,
    Cuenta.sistema,
)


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
    sistema_solicitante: OrigenTransaccion | None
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


def suma_por_tipo_movimiento(
    tipo: TipoMovimiento, extra: ColumnElement[bool] | None = None
) -> ColumnElement[Decimal]:
    condicion = (
        (Movimiento.tipo_movimiento == tipo) & extra
        if extra is not None
        else (Movimiento.tipo_movimiento == tipo)
    )
    return func.coalesce(func.sum(case((condicion, Movimiento.importe), else_=CERO)), CERO)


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

    async def titular_de(self, numero_cuenta: str) -> str | None:
        return await self.sesion.scalar(
            select(Cliente.nombre)
            .join(Cuenta, Cuenta.id_cliente == Cliente.id_cliente)
            .where(Cuenta.numero_cuenta == numero_cuenta)
        )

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
        await iniciar_lectura_consistente(self.sesion)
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

        filas = (
            await self.sesion.execute(
                select(*COLUMNAS_CUENTA)
                .join(Cliente, Cliente.id_cliente == Cuenta.id_cliente)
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

        ultimos_por_cuenta = await self._ultimos_movimientos([fila.numero_cuenta for fila in filas])
        cuentas = [
            CuentaResumida(
                numero_cuenta=fila.numero_cuenta,
                titular=fila.nombre,
                tipo_cliente=TipoCliente(fila.tipo_cliente),
                estatus=EstatusCuenta(fila.estatus),
                saldo=cuantizar(fila.saldo),
                fecha_apertura=fila.fecha_apertura,
                sistema=SistemaSolicitante(fila.sistema) if fila.sistema is not None else None,
                ultimo_movimiento=con_zona_hermosillo(ultimos_por_cuenta.get(fila.numero_cuenta)),
            )
            for fila in filas
        ]
        return cuentas, total_entero

    async def obtener_detalle(self, numero_cuenta: str) -> CuentaDetallada | None:
        if not CUENTA_RE.fullmatch(numero_cuenta):
            return None

        await iniciar_lectura_consistente(self.sesion)
        fila = (
            await self.sesion.execute(
                select(*COLUMNAS_CUENTA)
                .join(Cliente, Cliente.id_cliente == Cuenta.id_cliente)
                .where(
                    Cuenta.numero_cuenta == numero_cuenta,
                    Cuenta.visible_en_consultas.is_(True),
                )
            )
        ).one_or_none()
        if fila is None:
            return None

        ultimos = await self._ultimos_movimientos([numero_cuenta])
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
            saldo=cuantizar(fila.saldo),
            fecha_apertura=fila.fecha_apertura,
            sistema=SistemaSolicitante(fila.sistema) if fila.sistema is not None else None,
            ultimo_movimiento=con_zona_hermosillo(ultimos.get(numero_cuenta)),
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

        await iniciar_lectura_consistente(self.sesion)
        saldo_actual = await self.sesion.scalar(
            select(Cuenta.saldo).where(
                Cuenta.numero_cuenta == numero_cuenta,
                Cuenta.visible_en_consultas.is_(True),
            )
        )
        if saldo_actual is None:
            return None

        periodo, total_entero = await self._calcular_periodo(
            numero_cuenta, saldo_actual, desde, hasta
        )
        movimientos = (
            await self._consultar_pagina_movimientos(
                numero_cuenta, desde, hasta, limite, desplazamiento
            )
            if total_entero > 0
            else []
        )
        return EstadoCuentaDatos(
            numero_cuenta=numero_cuenta,
            periodo=periodo,
            total=total_entero,
            movimientos=movimientos,
        )

    async def _ultimos_movimientos(self, numeros: list[str]) -> dict[str, datetime]:
        if not numeros:
            return {}
        filas = (
            await self.sesion.execute(
                select(
                    Movimiento.numero_cuenta,
                    func.max(Transaccion.fecha_hora).label("ultimo_movimiento"),
                )
                .join(Transaccion, Transaccion.folio_operacion == Movimiento.folio_operacion)
                .where(Movimiento.numero_cuenta.in_(numeros))
                .group_by(Movimiento.numero_cuenta)
            )
        ).all()
        return {
            fila.numero_cuenta: fila.ultimo_movimiento
            for fila in filas
            if fila.ultimo_movimiento is not None
        }

    async def _calcular_periodo(
        self,
        numero_cuenta: str,
        saldo_actual: Decimal,
        desde: date | None,
        hasta: date | None,
    ) -> tuple[PeriodoCuentaDatos, int]:
        condiciones_base: list[ColumnElement[bool]] = [Movimiento.numero_cuenta == numero_cuenta]
        if desde is not None:
            condiciones_base.append(Transaccion.fecha_hora >= datetime.combine(desde, time.min))

        if hasta is not None and hasta < date.max:
            limite_posterior = datetime.combine(hasta + timedelta(days=1), time.min)
            en_rango = Transaccion.fecha_hora < limite_posterior
            es_posterior = Transaccion.fecha_hora >= limite_posterior
            resumen = (
                await self.sesion.execute(
                    select(
                        func.coalesce(func.sum(case((en_rango, 1), else_=0)), 0).label("total"),
                        suma_por_tipo_movimiento(TipoMovimiento.DEPOSITO, en_rango).label("abonos"),
                        suma_por_tipo_movimiento(TipoMovimiento.RETIRO, en_rango).label("cargos"),
                        suma_por_tipo_movimiento(TipoMovimiento.DEPOSITO, es_posterior).label(
                            "abonos_posteriores"
                        ),
                        suma_por_tipo_movimiento(TipoMovimiento.RETIRO, es_posterior).label(
                            "cargos_posteriores"
                        ),
                    )
                    .select_from(Movimiento)
                    .join(Transaccion, Transaccion.folio_operacion == Movimiento.folio_operacion)
                    .where(*condiciones_base)
                )
            ).one()
            abonos_posteriores = cuantizar(resumen.abonos_posteriores)
            cargos_posteriores = cuantizar(resumen.cargos_posteriores)
        else:
            resumen = (
                await self.sesion.execute(
                    select(
                        func.count().label("total"),
                        suma_por_tipo_movimiento(TipoMovimiento.DEPOSITO).label("abonos"),
                        suma_por_tipo_movimiento(TipoMovimiento.RETIRO).label("cargos"),
                    )
                    .select_from(Movimiento)
                    .join(Transaccion, Transaccion.folio_operacion == Movimiento.folio_operacion)
                    .where(*condiciones_base)
                )
            ).one()
            abonos_posteriores = CERO
            cargos_posteriores = CERO

        abonos = cuantizar(resumen.abonos)
        cargos = cuantizar(resumen.cargos)
        saldo_final = cuantizar(Decimal(saldo_actual) - abonos_posteriores + cargos_posteriores)
        saldo_inicial = cuantizar(saldo_final - abonos + cargos)
        periodo = PeriodoCuentaDatos(
            desde=desde,
            hasta=hasta,
            saldo_inicial=saldo_inicial,
            abonos=abonos,
            cargos=cargos,
            saldo_final=saldo_final,
        )
        return periodo, int(resumen.total or 0)

    async def _consultar_pagina_movimientos(
        self,
        numero_cuenta: str,
        desde: date | None,
        hasta: date | None,
        limite: int,
        desplazamiento: int,
    ) -> list[MovimientoCuentaDatos]:
        condiciones_rango = [
            Movimiento.numero_cuenta == numero_cuenta,
            *condiciones_rango_fecha(Transaccion.fecha_hora, desde, hasta),
        ]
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

        movimientos: list[MovimientoCuentaDatos] = []
        for fila in filas:
            tipo_op = TipoOperacion(fila.tipo_operacion)
            fecha_hora = con_zona_hermosillo(fila.fecha_hora)
            assert fecha_hora is not None
            movimientos.append(
                MovimientoCuentaDatos(
                    folio_operacion=fila.folio_operacion,
                    fecha_hora=fecha_hora,
                    tipo_movimiento=TipoMovimiento(fila.tipo_movimiento),
                    tipo_operacion=tipo_op,
                    importe=cuantizar(fila.importe),
                    saldo_resultante=cuantizar(fila.saldo_resultante),
                    contraparte=contraparte_de(
                        numero_cuenta, tipo_op, fila.cuenta_origen, fila.cuenta_destino
                    ),
                    sistema_solicitante=(
                        OrigenTransaccion(fila.sistema_solicitante)
                        if fila.sistema_solicitante is not None
                        else None
                    ),
                    concepto=fila.concepto,
                )
            )
        return movimientos
