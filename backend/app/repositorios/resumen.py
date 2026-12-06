from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import ColumnElement, Date, case, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.dominio import (
    CERO,
    DOS_DECIMALES,
    CodigoRechazo,
    Estatus,
    SistemaSolicitante,
    TipoOperacion,
)
from app.modelos import CatalogoRechazo, Transaccion
from app.repositorios.consultas import (
    con_zona_hermosillo,
    condiciones_rango_fecha,
    iniciar_lectura_consistente,
)

ORDEN_TIPOS = (
    TipoOperacion.TRANSFERENCIA,
    TipoOperacion.DEPOSITO,
    TipoOperacion.RETIRO,
)


@dataclass(frozen=True)
class TotalesResumenDatos:
    total: int
    aprobadas: int
    rechazadas: int
    importe_aprobado: Decimal
    ultima_actividad: datetime | None


@dataclass(frozen=True)
class ResumenPorSistemaDatos:
    sistema_solicitante: SistemaSolicitante | None
    total: int
    aprobadas: int
    rechazadas: int
    importe_aprobado: Decimal
    codigo_rechazo_frecuente: CodigoRechazo | None
    ultima_actividad: datetime | None


@dataclass(frozen=True)
class ResumenPorCodigoDatos:
    codigo_rechazo: CodigoRechazo
    motivo: str
    total: int


@dataclass(frozen=True)
class ResumenPorTipoDatos:
    tipo_operacion: TipoOperacion
    total: int
    aprobadas: int


@dataclass(frozen=True)
class ActividadDiariaDatos:
    fecha: date
    aprobadas: int
    rechazadas: int


@dataclass(frozen=True)
class ResumenOperacionDatos:
    desde: date | None
    hasta: date | None
    totales: TotalesResumenDatos
    por_sistema: list[ResumenPorSistemaDatos]
    por_codigo: list[ResumenPorCodigoDatos]
    por_tipo: list[ResumenPorTipoDatos]
    por_dia: list[ActividadDiariaDatos]


def suma_estatus(estatus: Estatus) -> ColumnElement[int]:
    return func.coalesce(func.sum(case((Transaccion.estatus == estatus, 1), else_=0)), 0)


class RepositorioResumen:
    def __init__(self, sesion: AsyncSession) -> None:
        self.sesion = sesion

    async def consultar(self, desde: date | None, hasta: date | None) -> ResumenOperacionDatos:
        await iniciar_lectura_consistente(self.sesion)
        condiciones = condiciones_rango_fecha(Transaccion.fecha_hora, desde, hasta)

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
                                else_=CERO,
                            )
                        ),
                        CERO,
                    ).label("importe_aprobado"),
                    func.max(Transaccion.fecha_hora).label("ultima_actividad"),
                )
                .where(*condiciones)
                .group_by(Transaccion.sistema_solicitante)
            )
        ).all()
        mapa_sistema = {fila.sistema_solicitante: fila for fila in filas_sistema}

        total_tx = sum(int(f.total) for f in filas_sistema)
        total_aprobadas = sum(int(f.aprobadas) for f in filas_sistema)
        total_rechazadas = sum(int(f.rechazadas) for f in filas_sistema)
        importe_total = sum((Decimal(f.importe_aprobado) for f in filas_sistema), CERO).quantize(
            DOS_DECIMALES
        )
        fechas_sistema = [
            f.ultima_actividad for f in filas_sistema if f.ultima_actividad is not None
        ]
        totales = TotalesResumenDatos(
            total=total_tx,
            aprobadas=total_aprobadas,
            rechazadas=total_rechazadas,
            importe_aprobado=importe_total,
            ultima_actividad=con_zona_hermosillo(max(fechas_sistema)) if fechas_sistema else None,
        )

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
        conteo_por_codigo: dict[str, int] = {}
        for fila in filas_rechazos_sistema:
            if fila.codigo_rechazo is None:
                continue
            cantidad = int(fila.cantidad)
            conteo_por_codigo[fila.codigo_rechazo] = (
                conteo_por_codigo.get(fila.codigo_rechazo, 0) + cantidad
            )
            actual = frecuente_por_sistema.get(fila.sistema_solicitante)
            # En empate de frecuencia, se elige el código menor lexicográficamente.
            if (
                actual is None
                or cantidad > actual[0]
                or (cantidad == actual[0] and fila.codigo_rechazo < actual[1])
            ):
                frecuente_por_sistema[fila.sistema_solicitante] = (cantidad, fila.codigo_rechazo)

        claves_sistema: list[SistemaSolicitante | None] = list(SistemaSolicitante)
        if None in mapa_sistema:
            claves_sistema.append(None)

        por_sistema: list[ResumenPorSistemaDatos] = []
        for clave in claves_sistema:
            fila = mapa_sistema.get(clave)
            frecuente = frecuente_por_sistema.get(clave)
            por_sistema.append(
                ResumenPorSistemaDatos(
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

        filas_catalogo = (
            await self.sesion.execute(
                select(CatalogoRechazo.codigo, CatalogoRechazo.motivo).order_by(
                    CatalogoRechazo.codigo
                )
            )
        ).all()
        por_codigo = [
            ResumenPorCodigoDatos(
                codigo_rechazo=CodigoRechazo(fila.codigo),
                motivo=fila.motivo,
                total=conteo_por_codigo.get(fila.codigo, 0),
            )
            for fila in filas_catalogo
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
            ResumenPorTipoDatos(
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
            ActividadDiariaDatos(
                fecha=fila.fecha,
                aprobadas=int(fila.aprobadas),
                rechazadas=int(fila.rechazadas),
            )
            for fila in filas_dias
        ]

        return ResumenOperacionDatos(
            desde=desde,
            hasta=hasta,
            totales=totales,
            por_sistema=por_sistema,
            por_codigo=por_codigo,
            por_tipo=por_tipo,
            por_dia=por_dia,
        )
