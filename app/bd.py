from collections.abc import AsyncIterator

from fastapi import Request
from pydantic import SecretStr
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)


def crear_motor(
    url_bd: SecretStr, timeout_bloqueo_ms: int, timeout_consulta_ms: int
) -> AsyncEngine:
    # Sin límite, una cuenta bloqueada colgaría la solicitud; al vencer, termina en R05.
    timeouts = {
        "lock_timeout": str(timeout_bloqueo_ms),
        "statement_timeout": str(timeout_consulta_ms),
    }
    return create_async_engine(
        url_bd.get_secret_value(),
        pool_pre_ping=True,
        connect_args={"server_settings": timeouts},
    )


def crear_fabrica_sesiones(motor: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(motor, expire_on_commit=False)


async def obtener_sesion(request: Request) -> AsyncIterator[AsyncSession]:
    async with request.app.state.fabrica_sesiones() as sesion:
        yield sesion
