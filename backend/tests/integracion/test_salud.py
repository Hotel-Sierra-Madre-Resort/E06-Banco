import logging
import re


async def test_salud_responde_200_cuando_bd_esta_disponible(cliente):
    respuesta = await cliente.get("/api/salud")

    assert respuesta.status_code == 200
    assert respuesta.headers["cache-control"] == "no-store"
    assert respuesta.json() == {"estatus": "ok", "base_de_datos": "ok"}


async def test_salud_responde_503_cuando_bd_no_responde(cliente_sin_bd, caplog):
    with caplog.at_level(logging.WARNING, logger="app.api.salud"):
        respuesta = await cliente_sin_bd.get("/api/salud")

    assert respuesta.status_code == 503
    assert respuesta.headers["cache-control"] == "no-store"
    assert respuesta.json()["error"] == "SERVICIO_NO_DISPONIBLE"
    [registro] = [r for r in caplog.records if r.name == "app.api.salud"]
    assert registro.levelno == logging.WARNING
    assert registro.exc_info is None
    mensaje = registro.getMessage()
    assert re.fullmatch(
        r"Fallo en verificación de salud contra la base de datos: [A-Za-z_]\w*", mensaje
    )
    for secreto in ("127.0.0.1", "banco_pruebas", "clave"):
        assert secreto not in mensaje
