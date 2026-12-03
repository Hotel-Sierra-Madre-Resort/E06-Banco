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
