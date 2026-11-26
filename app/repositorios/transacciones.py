from datetime import datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.modelos import Movimiento, Transaccion, folio_operacion_seq


class RepositorioTransacciones:
    def __init__(self, sesion: AsyncSession) -> None:
        self.sesion = sesion

    async def reservar_folio_operacion(self, fecha_hora: datetime) -> str:
        numero = await self.sesion.scalar(folio_operacion_seq.next_value())
        return f"OP-{fecha_hora.year}-{numero:06d}"

    async def registrar(self, transaccion: Transaccion, movimientos: list[Movimiento]) -> None:
        # Sin relationship() SQLAlchemy no ordena por FK: la transacción debe existir antes.
        self.sesion.add(transaccion)
        await self.sesion.flush()
        self.sesion.add_all(movimientos)
        await self.sesion.flush()
