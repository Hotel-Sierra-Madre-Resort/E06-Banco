import asyncio
from collections.abc import AsyncIterator
from pathlib import Path

import httpx
import pytest
from alembic import command
from alembic.config import Config
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from app.configuracion import Configuracion
from app.main import crear_app
from tests.integracion.bd_pruebas import recrear_base, vaciar_tablas

RAIZ = Path(__file__).resolve().parents[2]


class ConfiguracionPruebas(BaseSettings):
    model_config = SettingsConfigDict(env_file=RAIZ / ".env", extra="ignore")

    url_bd_pruebas: str


@pytest.fixture(scope="session")
def url_bd_pruebas() -> str:
    return ConfiguracionPruebas().url_bd_pruebas


@pytest.fixture(scope="session")
def config_alembic(url_bd_pruebas: str) -> Config:
    config = Config(RAIZ / "alembic.ini", attributes={"configurar_logging": False})
    config.set_main_option("sqlalchemy.url", url_bd_pruebas.replace("%", "%%"))
    return config


@pytest.fixture(scope="session", autouse=True)
def base_migrada(url_bd_pruebas: str, config_alembic: Config) -> None:
    asyncio.run(recrear_base(url_bd_pruebas))
    command.upgrade(config_alembic, "head")


@pytest.fixture(autouse=True)
def bd_vacia(url_bd_pruebas: str, base_migrada: None) -> None:
    asyncio.run(vaciar_tablas(url_bd_pruebas))


@pytest.fixture
async def motor(url_bd_pruebas: str) -> AsyncIterator[AsyncEngine]:
    motor = create_async_engine(url_bd_pruebas)
    yield motor
    await motor.dispose()


@pytest.fixture
async def cliente(url_bd_pruebas: str) -> AsyncIterator[httpx.AsyncClient]:
    app = crear_app(Configuracion(_env_file=None, url_bd=url_bd_pruebas))
    transporte = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transporte, base_url="http://prueba") as cliente:
        yield cliente
    await app.state.motor.dispose()
