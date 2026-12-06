from datetime import date, datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import ColumnElement, Date, case, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.dominio import (
    ZONA_HORARIA,
    CodigoRechazo,
    Estatus,
    SistemaSolicitante,
    TipoOperacion,
)
from app.esquemas import (
    DOS_DECIMALES,
    ActividadDiaria,
    ResumenOperacion,
    ResumenPorCodigo,
    ResumenPorSistema,
    ResumenPorTipo,
    TotalesResumen,
)
from app.modelos import CatalogoRechazo, Transaccion

CERO = Decimal("0.00")
ORDEN_TIPOS = (
    TipoOperacion.TRANSFERENCIA,
    TipoOperacion.DEPOSITO,
    TipoOperacion.RETIRO,
)


def condiciones_fecha(desde: date | None, hasta: date | None) -> list[ColumnElement[bool]]:
    condiciones: list[ColumnElement[bool]] = []
    if desde is not None:
        condiciones.append(Transaccion.fecha_hora >= datetime.combine(desde, time.min))
    if hasta is not None and hasta < date.max:
        condiciones.append(
            Transaccion.fecha_hora < datetime.combine(hasta + timedelta(days=1), time.min)
        )
    return condiciones


def con_zona_hermosillo(fecha_hora: datetime | None) -> datetime | None:
    return fecha_hora.replace(tzinfo=ZONA_HORARIA) if fecha_hora is not None else None


def suma_estatus(estatus: Estatus) -> ColumnElement[int]:
    return func.coalesce(func.sum(case((Transaccion.estatus == estatus, 1), else_=0)), 0)


class RepositorioResumen:
    def __init__(self, sesion: AsyncSession) -> None:
        self.sesion = sesion

    async def consultar(self, desde: date | None, hasta: date | None) -> ResumenOperacion:
        condiciones = condiciones_fecha(desde, hasta)

        fila_totales = (
            await self.sesion.execute(
                select(
                    func.count().label("total"),
                    suma_estatus(Estatus.APROBADA).label("aprobadas"),
                    suma_estatus(Estatus.RECHAZADA).label("rechazadas"),
                    func.coalesce(
                        func.sum(
                            case(
                                (Transaccion.estatus == Estatus.APROBADA, Transaccion.importe),
                                else_=Decimal("0.00"),
                            )
                        ),
                        Decimal("0.00"),
                    ).label("importe_aprobado"),
                    func.max(Transaccion.fecha_hora).label("ultima_actividad"),
                )
                .select_from(Transaccion)
                .where(*condiciones)
            )
        ).one()

        totales = TotalesResumen(
            total=int(fila_totales.total or 0),
            aprobadas=int(fila_totales.aprobadas or 0),
            rechazadas=int(fila_totales.rechazadas or 0),
            importe_aprobado=Decimal(fila_totales.importe_aprobado).quantize(DOS_DECIMALES),
            ultima_actividad=con_zona_hermosillo(fila_totales.ultima_actividad),
        )

        filas_sistema = (
            await self.sesion.execute(
                select(
                    Transaccion.sistema_solicitante,
                    func.count().label("total"),
                    suma_estatus(Estatus.APROBADA).label("aprobadas"),
                    suma_estatus(Estatus.RECHAZADA).label("rechazadas"),
                    func.coalesce(
                        func.sum(
                            case(
                                (Transaccion.estatus == Estatus.APROBADA, Transaccion.importe),
                                else_=Decimal("0.00"),
                            )
                        ),
                        Decimal("0.00"),
                    ).label("importe_aprobado"),
                    func.max(Transaccion.fecha_hora).label("ultima_actividad"),
                )
                .where(*condiciones)
                .group_by(Transaccion.sistema_solicitante)
            )
        ).all()
        mapa_sistema = {fila.sistema_solicitante: fila for fila in filas_sistema}

        filas_rechazos_sistema = (
            await self.sesion.execute(
                select(
                    Transaccion.sistema_solicitante,
                    Transaccion.codigo_rechazo,
                    func.count().label("cantidad"),
                )
                .where(*condiciones, Transaccion.estatus == Estatus.RECHAZADA)
                .group_by(Transaccion.sistema_solicitante, Transaccion.codigo_rechazo)
            )
        ).all()
        frecuente_por_sistema: dict[str | None, tuple[int, str]] = {}
        for fila in filas_rechazos_sistema:
            if fila.codigo_rechazo is None:
                continue
            actual = frecuente_por_sistema.get(fila.sistema_solicitante)
            cantidad = int(fila.cantidad)
            # En empate de frecuencia, se elige el código menor lexicográficamente.
            if (
                actual is None
                or cantidad > actual[0]
                or (cantidad == actual[0] and fila.codigo_rechazo < actual[1])
            ):
                frecuente_por_sistema[fila.sistema_solicitante] = (cantidad, fila.codigo_rechazo)

        claves_sistema: list[str | None] = list(SistemaSolicitante)
        if None in mapa_sistema:
            claves_sistema.append(None)

        por_sistema: list[ResumenPorSistema] = []
        for clave in claves_sistema:
            fila = mapa_sistema.get(clave)
            frecuente = frecuente_por_sistema.get(clave)
            por_sistema.append(
                ResumenPorSistema(
                    sistema_solicitante=clave,
                    total=int(fila.total) if fila else 0,
                    aprobadas=int(fila.aprobadas) if fila else 0,
                    rechazadas=int(fila.rechazadas) if fila else 0,
                    importe_aprobado=(
                        Decimal(fila.importe_aprobado).quantize(DOS_DECIMALES) if fila else CERO
                    ),
                    codigo_rechazo_frecuente=CodigoRechazo(frecuente[1]) if frecuente else None,
                    ultima_actividad=con_zona_hermosillo(fila.ultima_actividad) if fila else None,
                )
            )

        sub_codigos = (
            select(
                Transaccion.codigo_rechazo.label("codigo"),
                func.count().label("total"),
            )
            .where(*condiciones, Transaccion.estatus == Estatus.RECHAZADA)
            .group_by(Transaccion.codigo_rechazo)
            .subquery()
        )
        filas_codigos = (
            await self.sesion.execute(
                select(
                    CatalogoRechazo.codigo,
                    CatalogoRechazo.motivo,
                    func.coalesce(sub_codigos.c.total, 0).label("total"),
                )
                .outerjoin(sub_codigos, CatalogoRechazo.codigo == sub_codigos.c.codigo)
                .order_by(CatalogoRechazo.codigo)
            )
        ).all()
        por_codigo = [
            ResumenPorCodigo(
                codigo_rechazo=CodigoRechazo(fila.codigo),
                motivo=fila.motivo,
                total=int(fila.total),
            )
            for fila in filas_codigos
        ]

        filas_tipos = (
            await self.sesion.execute(
                select(
                    Transaccion.tipo_operacion,
                    func.count().label("total"),
                    suma_estatus(Estatus.APROBADA).label("aprobadas"),
                )
                .where(*condiciones)
                .group_by(Transaccion.tipo_operacion)
            )
        ).all()
        mapa_tipos = {fila.tipo_operacion: fila for fila in filas_tipos}
        por_tipo = [
            ResumenPorTipo(
                tipo_operacion=tipo,
                total=int(mapa_tipos[tipo].total) if tipo in mapa_tipos else 0,
                aprobadas=int(mapa_tipos[tipo].aprobadas) if tipo in mapa_tipos else 0,
            )
            for tipo in ORDEN_TIPOS
        ]

        fecha_col = cast(Transaccion.fecha_hora, Date)
        filas_dias = (
            await self.sesion.execute(
                select(
                    fecha_col.label("fecha"),
                    suma_estatus(Estatus.APROBADA).label("aprobadas"),
                    suma_estatus(Estatus.RECHAZADA).label("rechazadas"),
                )
                .where(*condiciones)
                .group_by(fecha_col)
                .order_by(fecha_col.asc())
            )
        ).all()
        por_dia = [
            ActividadDiaria(
                fecha=fila.fecha,
                aprobadas=int(fila.aprobadas),
                rechazadas=int(fila.rechazadas),
            )
            for fila in filas_dias
        ]

        return ResumenOperacion(
            desde=desde,
            hasta=hasta,
            totales=totales,
            por_sistema=por_sistema,
            por_codigo=por_codigo,
            por_tipo=por_tipo,
            por_dia=por_dia,
        )
