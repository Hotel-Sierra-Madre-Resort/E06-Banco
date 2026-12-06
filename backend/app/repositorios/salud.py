from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


async def verificar_conexion(sesion: AsyncSession) -> None:
    await sesion.execute(text("SELECT 1"))
