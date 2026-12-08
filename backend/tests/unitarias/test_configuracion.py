from pathlib import Path

import pytest
from pydantic import ValidationError

from app.configuracion import Configuracion

URL_VALIDA = "postgresql+asyncpg://usuario:clave@postgres:5432/banco"
URL_PROPIETARIO = "postgresql+asyncpg://dueno:clave@postgres:5432/banco"
RAIZ = Path(__file__).resolve().parents[3]


@pytest.fixture(autouse=True)
def entorno_limpio(monkeypatch):
    for variable in (
        "URL_BD",
        "URL_BD_PROPIETARIO",
        "ORIGENES_CORS",
        "TIMEOUT_BLOQUEO_MS",
        "TIMEOUT_CONSULTA_MS",
        "URL_NOTIFICACION_GEE",
        "TIMEOUT_NOTIFICACION_GEE_S",
        "CLAVE_VENTANILLA",
    ):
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

    assert configuracion.url_bd.get_secret_value() == URL_VALIDA


def test_no_expone_la_contrasena_de_la_bd():
    configuracion = Configuracion(_env_file=None, url_bd=URL_VALIDA)

    assert "usuario:clave@" not in repr(configuracion)


def test_lee_la_url_del_propietario_de_variable_de_entorno(monkeypatch):
    monkeypatch.setenv("URL_BD", URL_VALIDA)
    monkeypatch.setenv("URL_BD_PROPIETARIO", URL_PROPIETARIO)

    configuracion = Configuracion(_env_file=None)

    assert configuracion.url_de_propietario().get_secret_value() == URL_PROPIETARIO


def test_pedir_la_url_del_propietario_sin_definirla_falla_con_error_claro():
    configuracion = Configuracion(_env_file=None, url_bd=URL_VALIDA)

    with pytest.raises(ValueError, match="URL_BD_PROPIETARIO"):
        configuracion.url_de_propietario()


def test_rechaza_url_del_propietario_sin_driver_asyncpg():
    with pytest.raises(ValidationError, match="asyncpg"):
        Configuracion(
            _env_file=None,
            url_bd=URL_VALIDA,
            url_bd_propietario="postgresql://dueno:clave@postgres:5432/banco",
        )


def test_lee_los_timeouts_del_entorno(monkeypatch):
    monkeypatch.setenv("URL_BD", URL_VALIDA)
    monkeypatch.setenv("TIMEOUT_BLOQUEO_MS", "1234")
    monkeypatch.setenv("TIMEOUT_CONSULTA_MS", "5678")

    configuracion = Configuracion(_env_file=None)

    assert (configuracion.timeout_bloqueo_ms, configuracion.timeout_consulta_ms) == (1234, 5678)


@pytest.mark.parametrize("variable", ["TIMEOUT_BLOQUEO_MS", "TIMEOUT_CONSULTA_MS"])
@pytest.mark.parametrize("valor", ["0", "-1"])
def test_rechaza_timeouts_que_no_son_positivos_porque_0_los_desactiva(monkeypatch, variable, valor):
    monkeypatch.setenv("URL_BD", URL_VALIDA)
    monkeypatch.setenv(variable, valor)

    with pytest.raises(ValidationError, match=variable.lower()):
        Configuracion(_env_file=None)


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
    valores = dict(
        (linea.split("=", 1)[0].strip(), linea.split("=", 1)[1].strip())
        for linea in lineas
        if "=" in linea and not linea.lstrip().startswith("#")
    )

    otras = {"URL_BD_PRUEBAS", "POSTGRES_APP_PASSWORD"}
    esperadas = {campo.upper() for campo in Configuracion.model_fields} | otras
    assert esperadas <= set(valores)
    assert valores["URL_NOTIFICACION_GEE"] == ""
    assert valores["CLAVE_VENTANILLA"] == ""


def test_lee_env_desde_el_directorio_padre(tmp_path, monkeypatch):
    (tmp_path / ".env").write_text(f"URL_BD={URL_VALIDA}\n", encoding="utf-8")
    subdirectorio = tmp_path / "backend"
    subdirectorio.mkdir()
    monkeypatch.chdir(subdirectorio)

    configuracion = Configuracion()

    assert configuracion.url_bd.get_secret_value() == URL_VALIDA


def test_notificacion_gee_esta_desactivada_por_defecto():
    configuracion = Configuracion(_env_file=None, url_bd=URL_VALIDA)

    assert configuracion.url_notificacion_gee is None
    assert configuracion.timeout_notificacion_gee_s == 10.0


@pytest.mark.parametrize("valor", ["", "   "])
def test_url_notificacion_gee_vacia_se_interpreta_como_none(monkeypatch, valor):
    monkeypatch.setenv("URL_BD", URL_VALIDA)
    monkeypatch.setenv("URL_NOTIFICACION_GEE", valor)

    configuracion = Configuracion(_env_file=None)

    assert configuracion.url_notificacion_gee is None


def test_lee_url_y_timeout_de_notificacion_gee(monkeypatch):
    monkeypatch.setenv("URL_BD", URL_VALIDA)
    monkeypatch.setenv(
        "URL_NOTIFICACION_GEE",
        "https://e10-gee-api.vercel.app/api/eventos/estado-transferencia",
    )
    monkeypatch.setenv("TIMEOUT_NOTIFICACION_GEE_S", "12.5")

    configuracion = Configuracion(_env_file=None)

    assert (
        str(configuracion.url_notificacion_gee)
        == "https://e10-gee-api.vercel.app/api/eventos/estado-transferencia"
    )
    assert configuracion.timeout_notificacion_gee_s == 12.5


@pytest.mark.parametrize(
    "url",
    [
        "no-es-url",
        "ftp://ejemplo.com/ruta",
        "http://e10-gee-api.vercel.app/hook",
        "https://u:p@e10-gee-api.vercel.app/hook",
        "https://169.254.169.254/hook",
        "https://127.0.0.1/hook",
        "https://localhost/hook",
        "https://[::1]/hook",
    ],
)
def test_rechaza_url_notificacion_gee_invalida(monkeypatch, url):
    monkeypatch.setenv("URL_BD", URL_VALIDA)
    monkeypatch.setenv("URL_NOTIFICACION_GEE", url)

    with pytest.raises(ValidationError, match="url_notificacion_gee"):
        Configuracion(_env_file=None)


@pytest.mark.parametrize("valor", ["0", "-5", "nan", "inf", "-inf", "", "60.1", "10000"])
def test_rechaza_timeout_notificacion_gee_fuera_de_rango(monkeypatch, valor):
    monkeypatch.setenv("URL_BD", URL_VALIDA)
    monkeypatch.setenv("TIMEOUT_NOTIFICACION_GEE_S", valor)

    with pytest.raises(ValidationError, match="timeout_notificacion_gee_s"):
        Configuracion(_env_file=None)


CLAVE_DE_PRUEBA = "k" * 32


def test_sin_clave_de_ventanilla_queda_deshabilitada():
    assert Configuracion(_env_file=None, url_bd=URL_VALIDA).clave_ventanilla is None


@pytest.mark.parametrize("valor", ["", "   "])
def test_clave_de_ventanilla_vacia_equivale_a_deshabilitada(monkeypatch, valor):
    monkeypatch.setenv("URL_BD", URL_VALIDA)
    monkeypatch.setenv("CLAVE_VENTANILLA", valor)

    assert Configuracion(_env_file=None).clave_ventanilla is None


def test_clave_de_ventanilla_corta_falla_al_arrancar():
    with pytest.raises(ValidationError, match="32"):
        Configuracion(_env_file=None, url_bd=URL_VALIDA, clave_ventanilla="k" * 31)


@pytest.mark.parametrize("valor", [" " + "k" * 32, "k" * 32 + " ", " " * 31 + "k"])
def test_clave_de_ventanilla_con_espacios_en_extremos_falla_al_arrancar(valor):
    with pytest.raises(ValidationError, match="espacios"):
        Configuracion(_env_file=None, url_bd=URL_VALIDA, clave_ventanilla=valor)


def test_lee_la_clave_de_ventanilla_sin_exponerla(monkeypatch):
    monkeypatch.setenv("URL_BD", URL_VALIDA)
    monkeypatch.setenv("CLAVE_VENTANILLA", CLAVE_DE_PRUEBA)

    configuracion = Configuracion(_env_file=None)

    assert configuracion.clave_ventanilla.get_secret_value() == CLAVE_DE_PRUEBA
    assert CLAVE_DE_PRUEBA not in repr(configuracion)
