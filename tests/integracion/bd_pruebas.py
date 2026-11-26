from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import asyncpg
from sqlalchemy.engine import make_url

TABLAS_DE_DATOS = "movimiento, transaccion, cuenta, cliente"


def dsn_asyncpg(url: str, base: str | None = None) -> str:
    destino = make_url(url).set(drivername="postgresql")
    if base:
        destino = destino.set(database=base)
    return destino.render_as_string(hide_password=False)


def exigir_base_de_pruebas(url: str) -> str:
    nombre = make_url(url).database or ""
    if not nombre.endswith("_pruebas"):
        raise ValueError(f"URL_BD_PRUEBAS debe apuntar a una base *_pruebas, no {nombre!r}.")
    return nombre


@asynccontextmanager
async def conectar(url: str, base: str | None = None) -> AsyncIterator[asyncpg.Connection]:
    conexion = await asyncpg.connect(dsn_asyncpg(url, base))
    try:
        yield conexion
    finally:
        await conexion.close()


async def recrear_base(url: str) -> None:
    nombre = exigir_base_de_pruebas(url)
    async with conectar(url, base="postgres") as conexion:
        await conexion.execute(f'DROP DATABASE IF EXISTS "{nombre}" WITH (FORCE)')
        await conexion.execute(f'CREATE DATABASE "{nombre}"')


async def vaciar_tablas(url: str) -> None:
    exigir_base_de_pruebas(url)
    async with conectar(url) as conexion:
        await conexion.execute(f"TRUNCATE {TABLAS_DE_DATOS} RESTART IDENTITY")
        secuencias = await conexion.fetch(
            "SELECT sequencename FROM pg_sequences WHERE sequencename LIKE 'folio_operacion%'"
        )
        for (secuencia,) in secuencias:
            await conexion.execute(f'ALTER SEQUENCE "{secuencia}" RESTART')
