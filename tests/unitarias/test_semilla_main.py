from app import semilla
from app.configuracion import Configuracion

URL_APP = "postgresql+asyncpg://banco_app:clave@postgres:5432/banco"
URL_PROPIETARIO = "postgresql+asyncpg://banco:clave@postgres:5432/banco"


class MotorFalso:
    async def dispose(self) -> None:
        pass


async def test_la_semilla_se_conecta_con_el_rol_dueno(monkeypatch):
    urls = []
    configuracion = Configuracion(
        _env_file=None, url_bd=URL_APP, url_bd_propietario=URL_PROPIETARIO
    )
    monkeypatch.setattr(semilla, "obtener_configuracion", lambda: configuracion)
    monkeypatch.setattr(
        semilla, "crear_motor", lambda url, *_: urls.append(url.get_secret_value()) or MotorFalso()
    )

    async def cargar_sin_bd(motor) -> None:
        pass

    monkeypatch.setattr(semilla, "cargar_semilla", cargar_sin_bd)

    await semilla.main()

    assert urls == [URL_PROPIETARIO]
