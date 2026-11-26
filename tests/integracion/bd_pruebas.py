import asyncpg
from sqlalchemy.engine import make_url

TABLAS_DE_DATOS = "movimiento, transaccion, cuenta, cliente"


def dsn_asyncpg(url: str, base: str | None = None) -> str:
    destino = make_url(url).set(drivername="postgresql")
    if base:
        destino = destino.set(database=base)
    return destino.render_as_string(hide_password=False)


async def crear_base_si_no_existe(url: str) -> None:
    nombre = make_url(url).database
    conexion = await asyncpg.connect(dsn_asyncpg(url, base="postgres"))
    try:
        if not await conexion.fetchval("SELECT 1 FROM pg_database WHERE datname = $1", nombre):
            await conexion.execute(f'CREATE DATABASE "{nombre}"')
    finally:
        await conexion.close()


async def vaciar_tablas(url: str) -> None:
    conexion = await asyncpg.connect(dsn_asyncpg(url))
    try:
        await conexion.execute(f"TRUNCATE {TABLAS_DE_DATOS} RESTART IDENTITY")
        await conexion.execute("ALTER SEQUENCE folio_operacion_seq RESTART")
    finally:
        await conexion.close()
