import pytest

from app.configuracion import Configuracion
from app.main import crear_app
from tests.integracion.contrato import cliente_que_valida_el_contrato


@pytest.fixture
async def cliente_sin_bd():
    sin_bd = Configuracion(
        _env_file=None, url_bd="postgresql+asyncpg://banco:clave@127.0.0.1:1/banco_pruebas"
    )
    app = crear_app(sin_bd)
    try:
        async with cliente_que_valida_el_contrato(app) as cliente_local:
            yield cliente_local
    finally:
        await app.state.motor.dispose()


async def test_salud_responde_200_cuando_bd_esta_disponible(cliente):
    respuesta = await cliente.get("/api/salud")

    assert respuesta.status_code == 200
    assert respuesta.headers["cache-control"] == "no-store"
    assert respuesta.json() == {"estatus": "ok", "base_de_datos": "ok"}


async def test_salud_responde_503_cuando_bd_no_responde(cliente_sin_bd):
    respuesta = await cliente_sin_bd.get("/api/salud")

    assert respuesta.status_code == 503
    assert respuesta.headers["cache-control"] == "no-store"
    assert respuesta.json()["error"] == "SERVICIO_NO_DISPONIBLE"
