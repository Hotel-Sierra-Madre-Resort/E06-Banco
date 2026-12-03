import re
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta

from sqlalchemy import ColumnElement, Select, case, func, or_, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.dominio import (
    PATRON_FOLIO_OPERACION,
    CodigoRechazo,
    Estatus,
    SistemaSolicitante,
    TipoMovimiento,
    TipoOperacion,
    formatear_folio_operacion,
    secuencia_de_folios,
)
from app.modelos import CatalogoRechazo, Cliente, Cuenta, Movimiento, Transaccion

FOLIO_OPERACION_RE = re.compile(PATRON_FOLIO_OPERACION)


class FolioSolicitudRepetido(Exception):
    pass


@dataclass(frozen=True)
class FiltrosTransacciones:
    q: str | None = None
    estatus: Estatus | None = None
    tipo_operacion: TipoOperacion | None = None
    sistema_solicitante: SistemaSolicitante | None = None
    codigo_rechazo: CodigoRechazo | None = None
    desde: date | None = None
    hasta: date | None = None


@dataclass(frozen=True)
class TransaccionDetallada:
    transaccion: Transaccion
    titular_origen: str | None
    motivo_rechazo: str | None
    movimientos: list[Movimiento]


def escapar_like(texto: str) -> str:
    return texto.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def condiciones_filtro(filtros: FiltrosTransacciones) -> list[ColumnElement[bool]]:
    condiciones: list[ColumnElement[bool]] = []
    texto = (filtros.q or "").strip()
    if texto:
        patron = f"%{escapar_like(texto)}%"
        condiciones.append(
            or_(
                Transaccion.folio_operacion.ilike(patron, escape="\\"),
                Transaccion.folio_solicitud.ilike(patron, escape="\\"),
                Transaccion.cuenta_origen.ilike(patron, escape="\\"),
                Transaccion.cuenta_destino.ilike(patron, escape="\\"),
                Transaccion.concepto.ilike(patron, escape="\\"),
            )
        )
    for columna, valor in (
        (Transaccion.estatus, filtros.estatus),
        (Transaccion.tipo_operacion, filtros.tipo_operacion),
        (Transaccion.sistema_solicitante, filtros.sistema_solicitante),
        (Transaccion.codigo_rechazo, filtros.codigo_rechazo),
    ):
        if valor is not None:
            condiciones.append(columna == valor)
    if filtros.desde is not None:
        condiciones.append(Transaccion.fecha_hora >= datetime.combine(filtros.desde, time.min))
    if filtros.hasta is not None:
        if filtros.hasta < date.max:
            condiciones.append(
                Transaccion.fecha_hora
                < datetime.combine(filtros.hasta + timedelta(days=1), time.min)
            )
        else:
            condiciones.append(Transaccion.fecha_hora <= datetime.combine(date.max, time.max))
    return condiciones


def restriccion_violada(error: IntegrityError) -> str | None:
    return getattr(error.orig.__cause__, "constraint_name", None)


def por_folio_solicitud(folio_solicitud: str) -> Select[tuple[Transaccion]]:
    return select(Transaccion).where(Transaccion.folio_solicitud == folio_solicitud)


class RepositorioTransacciones:
    def __init__(self, sesion: AsyncSession) -> None:
        self.sesion = sesion

    async def buscar_por_folio_solicitud(self, folio_solicitud: str) -> Transaccion | None:
        return await self.sesion.scalar(por_folio_solicitud(folio_solicitud))

    async def obtener_por_folio_solicitud(self, folio_solicitud: str) -> Transaccion:
        return (await self.sesion.scalars(por_folio_solicitud(folio_solicitud))).one()

    async def reservar_folio_operacion(self, fecha_hora: datetime) -> str:
        numero = await self.sesion.scalar(
            text("SELECT nextval(CAST(:secuencia AS regclass))"),
            {"secuencia": secuencia_de_folios(fecha_hora.year)},
        )
        return formatear_folio_operacion(fecha_hora.year, numero)

    async def registrar(self, transaccion: Transaccion, movimientos: list[Movimiento]) -> None:
        """Lanza FolioSolicitudRepetido si otra solicitud con el mismo folio ya se registró."""
        # Sin relationship() SQLAlchemy no ordena por FK: la transacción debe existir antes.
        self.sesion.add(transaccion)
        try:
            await self.sesion.flush()
        except IntegrityError as error:
            if restriccion_violada(error) == "uk_transaccion_foliosolicitud":
                raise FolioSolicitudRepetido(transaccion.folio_solicitud) from error
            raise
        self.sesion.add_all(movimientos)
        await self.sesion.flush()

    async def listar(
        self, filtros: FiltrosTransacciones, limite: int, desplazamiento: int
    ) -> tuple[list[Transaccion], int]:
        condiciones = condiciones_filtro(filtros)
        total = await self.sesion.scalar(
            select(func.count()).select_from(Transaccion).where(*condiciones)
        )
        total_entero = int(total or 0)
        if total_entero == 0:
            return [], 0
        filas = (
            await self.sesion.scalars(
                select(Transaccion)
                .where(*condiciones)
                .order_by(Transaccion.fecha_hora.desc(), Transaccion.folio_operacion.desc())
                .limit(limite)
                .offset(desplazamiento)
            )
        ).all()
        return list(filas), total_entero

    async def obtener_detalle(self, folio_operacion: str) -> TransaccionDetallada | None:
        if not FOLIO_OPERACION_RE.fullmatch(folio_operacion):
            return None
        fila = (
            await self.sesion.execute(
                select(Transaccion, Cliente.nombre, CatalogoRechazo.motivo)
                .outerjoin(Cuenta, Cuenta.numero_cuenta == Transaccion.cuenta_origen)
                .outerjoin(Cliente, Cliente.id_cliente == Cuenta.id_cliente)
                .outerjoin(
                    CatalogoRechazo,
                    CatalogoRechazo.codigo == Transaccion.codigo_rechazo,
                )
                .where(Transaccion.folio_operacion == folio_operacion)
            )
        ).one_or_none()
        if fila is None:
            return None
        transaccion, titular_origen, motivo_rechazo = fila
        movimientos = list(
            (
                await self.sesion.scalars(
                    select(Movimiento)
                    .where(Movimiento.folio_operacion == folio_operacion)
                    .order_by(
                        case((Movimiento.tipo_movimiento == TipoMovimiento.RETIRO, 0), else_=1)
                    )
                )
            ).all()
        )
        return TransaccionDetallada(
            transaccion=transaccion,
            titular_origen=titular_origen,
            motivo_rechazo=motivo_rechazo,
            movimientos=movimientos,
        )
