from pathlib import Path

import pytest
from pydantic import ValidationError

from app.configuracion import Configuracion

URL_VALIDA = "postgresql+asyncpg://usuario:clave@postgres:5432/banco"
RAIZ = Path(__file__).resolve().parents[2]


@pytest.fixture(autouse=True)
def entorno_limpio(monkeypatch):
    for variable in ("URL_BD", "ENTORNO", "ORIGENES_CORS"):
        monkeypatch.delenv(variable, raising=False)


def test_falla_con_error_claro_si_falta_url_bd():
    with pytest.raises(ValidationError, match="url_bd"):
        Configuracion(_env_file=None)


def test_rechaza_url_bd_sin_driver_asyncpg():
    with pytest.raises(ValidationError, match="asyncpg"):
        Configuracion(_env_file=None, url_bd="postgresql://usuario:clave@postgres:5432/banco")


def test_lee_url_bd_de_variable_de_entorno(monkeypatch):
    monkeypatch.setenv("URL_BD", URL_VALIDA)

    configuracion = Configuracion(_env_file=None)

    assert configuracion.url_bd == URL_VALIDA


def test_entorno_por_defecto_es_local():
    assert Configuracion(_env_file=None, url_bd=URL_VALIDA).entorno == "local"


def test_rechaza_entorno_desconocido():
    with pytest.raises(ValidationError, match="entorno"):
        Configuracion(_env_file=None, url_bd=URL_VALIDA, entorno="staging")


def test_lee_origenes_cors_separados_por_coma(monkeypatch):
    monkeypatch.setenv("URL_BD", URL_VALIDA)
    monkeypatch.setenv("ORIGENES_CORS", "https://a.example, https://b.example")

    configuracion = Configuracion(_env_file=None)

    assert configuracion.origenes_cors == ["https://a.example", "https://b.example"]


def test_sin_origenes_cors_la_lista_queda_vacia(monkeypatch):
    monkeypatch.setenv("URL_BD", URL_VALIDA)
    monkeypatch.setenv("ORIGENES_CORS", "")

    assert Configuracion(_env_file=None).origenes_cors == []


def test_env_example_documenta_todas_las_variables():
    lineas = (RAIZ / ".env.example").read_text(encoding="utf-8").splitlines()
    variables = {
        linea.split("=", 1)[0].strip()
        for linea in lineas
        if "=" in linea and not linea.lstrip().startswith("#")
    }

    esperadas = {campo.upper() for campo in Configuracion.model_fields} | {"URL_BD_PRUEBAS"}
    assert esperadas <= variables
