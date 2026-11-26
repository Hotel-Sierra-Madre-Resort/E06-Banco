import httpx
import pytest

from app.configuracion import Configuracion
from app.main import crear_app

URL_VALIDA = "postgresql+asyncpg://usuario:clave@postgres:5432/banco"


def cliente_para(configuracion: Configuracion) -> httpx.AsyncClient:
    transporte = httpx.ASGITransport(app=crear_app(configuracion))
    return httpx.AsyncClient(transport=transporte, base_url="http://prueba")


@pytest.fixture
def configuracion() -> Configuracion:
    return Configuracion(_env_file=None, url_bd=URL_VALIDA, origenes_cors=[])


async def test_docs_responde_200_sin_conectarse_a_la_bd(configuracion):
    async with cliente_para(configuracion) as cliente:
        respuesta = await cliente.get("/docs")

    assert respuesta.status_code == 200


async def test_openapi_identifica_al_servicio(configuracion):
    async with cliente_para(configuracion) as cliente:
        esquema = (await cliente.get("/openapi.json")).json()

    assert esquema["info"]["title"] == "API de Transacciones Bancarias (E6 · BCO)"


async def test_cors_permite_un_origen_configurado():
    configuracion = Configuracion(
        _env_file=None, url_bd=URL_VALIDA, origenes_cors=["https://bitacora.example"]
    )
    async with cliente_para(configuracion) as cliente:
        respuesta = await cliente.options(
            "/openapi.json",
            headers={
                "Origin": "https://bitacora.example",
                "Access-Control-Request-Method": "GET",
            },
        )

    assert respuesta.headers["access-control-allow-origin"] == "https://bitacora.example"


async def test_sin_origenes_configurados_no_envia_cabeceras_cors(configuracion):
    async with cliente_para(configuracion) as cliente:
        respuesta = await cliente.get("/openapi.json", headers={"Origin": "https://otro.example"})

    assert "access-control-allow-origin" not in respuesta.headers
