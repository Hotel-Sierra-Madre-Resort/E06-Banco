from datetime import datetime

from sqlalchemy import Select, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.dominio import formatear_folio_operacion, secuencia_de_folios
from app.modelos import Movimiento, Transaccion


class FolioSolicitudRepetido(Exception):
    pass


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
