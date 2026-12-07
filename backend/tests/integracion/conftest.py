import asyncio
import itertools
from collections.abc import AsyncIterator, Awaitable, Callable
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Any

import httpx
import pytest
from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import event, insert
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from app.configuracion import Configuracion
from app.main import crear_app
from app.modelos import Cliente, Cuenta
from tests.integracion import datos
from tests.integracion.bd_pruebas import recrear_base, vaciar_tablas
from tests.integracion.contrato import cliente_que_valida_el_contrato

BACKEND = Path(__file__).resolve().parents[2]
RAIZ = Path(__file__).resolve().parents[3]


class ConfiguracionPruebas(BaseSettings):
    model_config = SettingsConfigDict(env_file=RAIZ / ".env", extra="ignore")

    url_bd_pruebas: str


@pytest.fixture(scope="session")
def url_bd_pruebas() -> str:
    return ConfiguracionPruebas().url_bd_pruebas


@pytest.fixture(scope="session")
def config_alembic(url_bd_pruebas: str) -> Config:
    config = Config(BACKEND / "alembic.ini", attributes={"configurar_logging": False})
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


def atender_con_el_rol_de_la_app(motor: AsyncEngine) -> None:
    """SET ROLE da a la app los permisos de banco_app sin necesitar su contraseña."""

    @event.listens_for(motor.sync_engine, "connect")
    def cambiar_de_rol(conexion_dbapi: Any, _registro: Any) -> None:
        cursor = conexion_dbapi.cursor()
        cursor.execute("SET ROLE banco_app")
        cursor.close()


@pytest.fixture
async def crear_app_de_pruebas(url_bd_pruebas: str) -> AsyncIterator[Callable[..., FastAPI]]:
    creadas: list[FastAPI] = []

    def crear(**ajustes: Any) -> FastAPI:
        ajustes.setdefault("url_notificacion_gee", None)
        ajustes.setdefault("clave_ventanilla", datos.CLAVE_VENTANILLA)
        app = crear_app(Configuracion(_env_file=None, url_bd=url_bd_pruebas, **ajustes))
        atender_con_el_rol_de_la_app(app.state.motor)
        creadas.append(app)
        return app

    yield crear
    for app in creadas:
        try:
            if app.state.notificador_gee is not None:
                await app.state.notificador_gee.cerrar()
        finally:
            await app.state.motor.dispose()


@pytest.fixture
def app(crear_app_de_pruebas: Callable[..., FastAPI]) -> FastAPI:
    return crear_app_de_pruebas()


@pytest.fixture
async def cliente(app: FastAPI) -> AsyncIterator[httpx.AsyncClient]:
    async with cliente_que_valida_el_contrato(app) as cliente:
        yield cliente


@pytest.fixture
async def cliente_sin_bd() -> AsyncIterator[httpx.AsyncClient]:
    sin_bd = Configuracion(
        _env_file=None, url_bd="postgresql+asyncpg://banco:clave@127.0.0.1:1/banco_pruebas"
    )
    app = crear_app(sin_bd)
    try:
        async with cliente_que_valida_el_contrato(app) as cliente_local:
            yield cliente_local
    finally:
        await app.state.motor.dispose()


CrearCuenta = Callable[..., Awaitable[None]]


@pytest.fixture
def crear_cuenta(motor: AsyncEngine) -> CrearCuenta:
    consecutivo = itertools.count(1)

    async def crear(
        numero: str,
        saldo: str = "1000.00",
        titular: str = "Mariana Salcido Ruiz",
        estatus: str = "ACTIVA",
        tipo_cliente: str = "GENERAL",
        sistema: str | None = None,
        visible_en_consultas: bool = True,
    ) -> None:
        n = next(consecutivo)
        cliente = {
            "nombre": titular,
            "tipo_cliente": tipo_cliente,
            "rfc": f"RFC{n:010d}",
            "correo": f"cliente{n}@example.com",
        }
        async with motor.begin() as conexion:
            id_cliente = await conexion.scalar(
                insert(Cliente).values(cliente).returning(Cliente.id_cliente)
            )
            await conexion.execute(
                insert(Cuenta).values(
                    numero_cuenta=numero,
                    id_cliente=id_cliente,
                    saldo=Decimal(saldo),
                    estatus=estatus,
                    fecha_apertura=date(2026, 1, 1),
                    sistema=sistema,
                    visible_en_consultas=visible_en_consultas,
                )
            )

    return crear


@pytest.fixture
async def cuentas_del_pr8(crear_cuenta):
    await crear_cuenta(datos.MARIANA, saldo="20000.00")
    await crear_cuenta(datos.LUIS, saldo="3000.00", titular="Luis Fernando Arce Molina")
    await crear_cuenta(
        datos.HOTEL, saldo="0.00", titular="Hotel Resort Sierra Madre", tipo_cliente="COMERCIAL"
    )
