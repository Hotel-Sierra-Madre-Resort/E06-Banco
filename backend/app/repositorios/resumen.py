from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from typing import Any

from sqlalchemy import ColumnElement, Date, case, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.dominio import (
    CERO,
    DOS_DECIMALES,
    CodigoRechazo,
    Estatus,
    OrigenTransaccion,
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
    sistema_solicitante: OrigenTransaccion | None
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


def _armar_totales(filas_sistema: list[Any]) -> TotalesResumenDatos:
    fechas = [f.ultima_actividad for f in filas_sistema if f.ultima_actividad is not None]
    importe_total = sum((Decimal(f.importe_aprobado) for f in filas_sistema), CERO).quantize(
        DOS_DECIMALES
    )
    return TotalesResumenDatos(
        total=sum(int(f.total) for f in filas_sistema),
        aprobadas=sum(int(f.aprobadas) for f in filas_sistema),
        rechazadas=sum(int(f.rechazadas) for f in filas_sistema),
        importe_aprobado=importe_total,
        ultima_actividad=con_zona_hermosillo(max(fechas)) if fechas else None,
    )


def _armar_por_sistema(
    mapa_sistema: dict[str | None, Any],
    frecuente_por_sistema: dict[str | None, str],
) -> list[ResumenPorSistemaDatos]:
    # Los 8 sistemas siempre; el Banco y la fila sin sistema, solo si tienen transacciones.
    claves: list[OrigenTransaccion | None] = [OrigenTransaccion(s) for s in SistemaSolicitante]
    claves += [clave for clave in (OrigenTransaccion.BCO, None) if clave in mapa_sistema]

    resultado: list[ResumenPorSistemaDatos] = []
    for clave in claves:
        fila = mapa_sistema.get(clave)
        codigo = frecuente_por_sistema.get(clave)
        resultado.append(
            ResumenPorSistemaDatos(
                sistema_solicitante=clave,
                total=int(fila.total) if fila else 0,
                aprobadas=int(fila.aprobadas) if fila else 0,
                rechazadas=int(fila.rechazadas) if fila else 0,
                importe_aprobado=(
                    Decimal(fila.importe_aprobado).quantize(DOS_DECIMALES) if fila else CERO
                ),
                codigo_rechazo_frecuente=CodigoRechazo(codigo) if codigo else None,
                ultima_actividad=con_zona_hermosillo(fila.ultima_actividad) if fila else None,
            )
        )
    return resultado


class RepositorioResumen:
    def __init__(self, sesion: AsyncSession) -> None:
        self.sesion = sesion

    async def consultar(self, desde: date | None, hasta: date | None) -> ResumenOperacionDatos:
        await iniciar_lectura_consistente(self.sesion)
        condiciones = condiciones_rango_fecha(Transaccion.fecha_hora, desde, hasta)

        filas_sistema = await self._consultar_sistemas(condiciones)
        frecuente_por_sistema, conteo_por_codigo = await self._consultar_rechazos(condiciones)
        mapa_sistema = {fila.sistema_solicitante: fila for fila in filas_sistema}

        return ResumenOperacionDatos(
            desde=desde,
            hasta=hasta,
            totales=_armar_totales(filas_sistema),
            por_sistema=_armar_por_sistema(mapa_sistema, frecuente_por_sistema),
            por_codigo=await self._consultar_por_codigo(conteo_por_codigo),
            por_tipo=await self._consultar_por_tipo(condiciones),
            por_dia=await self._consultar_por_dia(condiciones),
        )

    async def _consultar_sistemas(self, condiciones: list[ColumnElement[bool]]) -> list[Any]:
        return list(
            (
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
        )

    async def _consultar_rechazos(
        self, condiciones: list[ColumnElement[bool]]
    ) -> tuple[dict[str | None, str], dict[str, int]]:
        filas = (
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
        mejor_por_sistema: dict[str | None, tuple[int, str]] = {}
        conteo_por_codigo: dict[str, int] = {}
        for fila in filas:
            if fila.codigo_rechazo is None:
                continue
            cantidad = int(fila.cantidad)
            conteo_por_codigo[fila.codigo_rechazo] = (
                conteo_por_codigo.get(fila.codigo_rechazo, 0) + cantidad
            )
            actual = mejor_por_sistema.get(fila.sistema_solicitante)
            # En empate de frecuencia, se elige el código menor lexicográficamente.
            if (
                actual is None
                or cantidad > actual[0]
                or (cantidad == actual[0] and fila.codigo_rechazo < actual[1])
            ):
                mejor_por_sistema[fila.sistema_solicitante] = (cantidad, fila.codigo_rechazo)

        frecuente_por_sistema = {
            sistema: codigo for sistema, (_, codigo) in mejor_por_sistema.items()
        }
        return frecuente_por_sistema, conteo_por_codigo

    async def _consultar_por_codigo(
        self, conteo_por_codigo: dict[str, int]
    ) -> list[ResumenPorCodigoDatos]:
        filas = (
            await self.sesion.execute(
                select(CatalogoRechazo.codigo, CatalogoRechazo.motivo).order_by(
                    CatalogoRechazo.codigo
                )
            )
        ).all()
        return [
            ResumenPorCodigoDatos(
                codigo_rechazo=CodigoRechazo(fila.codigo),
                motivo=fila.motivo,
                total=conteo_por_codigo.get(fila.codigo, 0),
            )
            for fila in filas
        ]

    async def _consultar_por_tipo(
        self, condiciones: list[ColumnElement[bool]]
    ) -> list[ResumenPorTipoDatos]:
        filas = (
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
        mapa = {fila.tipo_operacion: fila for fila in filas}
        return [
            ResumenPorTipoDatos(
                tipo_operacion=tipo,
                total=int(mapa[tipo].total) if tipo in mapa else 0,
                aprobadas=int(mapa[tipo].aprobadas) if tipo in mapa else 0,
            )
            for tipo in ORDEN_TIPOS
        ]

    async def _consultar_por_dia(
        self, condiciones: list[ColumnElement[bool]]
    ) -> list[ActividadDiariaDatos]:
        fecha_col = cast(Transaccion.fecha_hora, Date)
        filas = (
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
        return [
            ActividadDiariaDatos(
                fecha=fila.fecha,
                aprobadas=int(fila.aprobadas),
                rechazadas=int(fila.rechazadas),
            )
            for fila in filas
        ]
