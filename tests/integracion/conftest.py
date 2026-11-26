import asyncio
from collections.abc import AsyncIterator
from pathlib import Path

import pytest
from alembic.config import Config
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from alembic import command
from tests.integracion.bd_pruebas import crear_base_si_no_existe, vaciar_tablas

RAIZ = Path(__file__).resolve().parents[2]


class ConfiguracionPruebas(BaseSettings):
    model_config = SettingsConfigDict(env_file=RAIZ / ".env", extra="ignore")

    url_bd_pruebas: str


@pytest.fixture(scope="session")
def url_bd_pruebas() -> str:
    url = ConfiguracionPruebas().url_bd_pruebas
    if not (make_url(url).database or "").endswith("_pruebas"):
        raise pytest.UsageError("URL_BD_PRUEBAS debe apuntar a una base *_pruebas.")
    return url


@pytest.fixture(scope="session")
def config_alembic(url_bd_pruebas: str) -> Config:
    config = Config(RAIZ / "alembic.ini")
    config.set_main_option("sqlalchemy.url", url_bd_pruebas.replace("%", "%%"))
    return config


@pytest.fixture(scope="session", autouse=True)
def base_migrada(url_bd_pruebas: str, config_alembic: Config) -> None:
    asyncio.run(crear_base_si_no_existe(url_bd_pruebas))
    command.upgrade(config_alembic, "head")


@pytest.fixture(autouse=True)
def bd_vacia(url_bd_pruebas: str, base_migrada: None) -> None:
    asyncio.run(vaciar_tablas(url_bd_pruebas))


@pytest.fixture
async def motor(url_bd_pruebas: str) -> AsyncIterator[AsyncEngine]:
    motor = create_async_engine(url_bd_pruebas)
    yield motor
    await motor.dispose()
