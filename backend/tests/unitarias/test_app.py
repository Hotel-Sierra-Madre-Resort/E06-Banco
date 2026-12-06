import httpx
import pytest

from app.configuracion import Configuracion
from app.main import ciclo_de_vida, crear_app

URL_VALIDA = "postgresql+asyncpg://usuario:clave@postgres:5432/banco"
URL_GEE = "https://e10-gee-api.vercel.app/api/eventos/estado-transferencia"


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


async def test_openapi_publica_desde_y_hasta_como_fechas_opcionales(configuracion):
    async with cliente_para(configuracion) as cliente:
        esquema = (await cliente.get("/openapi.json")).json()

    parametros = {p["name"]: p for p in esquema["paths"]["/api/transacciones"]["get"]["parameters"]}
    for nombre in ("desde", "hasta"):
        assert parametros[nombre]["in"] == "query"
        assert parametros[nombre]["required"] is False
        tipos = parametros[nombre]["schema"]["anyOf"]
        assert {"type": "string", "format": "date"} in tipos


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


def espiar_motor(app, al_liberar) -> None:
    motor_original = app.state.motor

    class MotorEspia:
        async def dispose(self) -> None:
            al_liberar()
            await motor_original.dispose()

    app.state.motor = MotorEspia()


async def test_ciclo_de_vida_cierra_notificador_y_motor_con_url_gee(monkeypatch):
    app = crear_app(
        Configuracion(
            _env_file=None,
            url_bd=URL_VALIDA,
            url_notificacion_gee=URL_GEE,
            timeout_notificacion_gee_s=7.5,
        )
    )
    assert app.state.notificador_gee is not None
    assert app.state.notificador_gee._timeout_s == 7.5
    eventos: list[str] = []
    cerrar_original = app.state.notificador_gee.cerrar

    async def cerrar_espia() -> None:
        eventos.append("cerrar")
        await cerrar_original()

    monkeypatch.setattr(app.state.notificador_gee, "cerrar", cerrar_espia)
    espiar_motor(app, lambda: eventos.append("dispose"))

    async with ciclo_de_vida(app):
        assert eventos == []

    assert eventos == ["cerrar", "dispose"]


async def test_ciclo_de_vida_sin_url_gee_libera_motor(configuracion):
    app = crear_app(configuracion)
    assert app.state.notificador_gee is None
    eventos: list[str] = []
    espiar_motor(app, lambda: eventos.append("dispose"))

    async with ciclo_de_vida(app):
        pass

    assert eventos == ["dispose"]


async def test_ciclo_de_vida_libera_motor_aunque_falle_cierre_del_notificador(monkeypatch):
    app = crear_app(Configuracion(_env_file=None, url_bd=URL_VALIDA, url_notificacion_gee=URL_GEE))
    eventos: list[str] = []

    async def cerrar_con_error() -> None:
        raise RuntimeError("fallo al cerrar cliente")

    monkeypatch.setattr(app.state.notificador_gee, "cerrar", cerrar_con_error)
    espiar_motor(app, lambda: eventos.append("dispose"))

    try:
        with pytest.raises(RuntimeError, match="fallo al cerrar cliente"):
            async with ciclo_de_vida(app):
                pass
        assert eventos == ["dispose"]
    finally:
        await app.state.notificador_gee._cliente.aclose()
