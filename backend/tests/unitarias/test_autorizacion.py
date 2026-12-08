import logging
from typing import Annotated

import httpx
import pytest
from fastapi import Depends, FastAPI
from pydantic import SecretStr

from app.api.autorizacion import exigir_clave_ventanilla, registrar_rechazos_de_ventanilla

CLAVE = "clave-de-ventanilla-de-32-caracteres"


def crear_app(clave: str | None) -> FastAPI:
    app = FastAPI()
    app.state.clave_ventanilla = SecretStr(clave) if clave is not None else None
    registrar_rechazos_de_ventanilla(app)

    @app.post("/protegido")
    async def protegido(_: Annotated[None, Depends(exigir_clave_ventanilla)]) -> dict[str, str]:
        return {"estatus": "ok"}

    return app


async def enviar(app: FastAPI, cabeceras: dict[str, str | bytes]) -> httpx.Response:
    transporte = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transporte, base_url="http://prueba") as cliente:
        return await cliente.post("/protegido", headers=cabeceras)


async def test_clave_correcta_deja_pasar():
    respuesta = await enviar(crear_app(CLAVE), {"Authorization": f"Bearer {CLAVE}"})

    assert respuesta.status_code == 200


@pytest.mark.parametrize(
    "cabeceras",
    [
        {},
        {"Authorization": "Bearer otra-clave-de-ventanilla-de-32-car"},
        {"Authorization": f"Basic {CLAVE}"},
        {"Authorization": CLAVE},
        {"Authorization": "Bearer "},
        {"Authorization": "Bearer clave-con-acento-ñ-de-32-caracteres".encode("latin-1")},
    ],
)
async def test_sin_clave_valida_responde_401_sin_distinguir_el_motivo(cabeceras, caplog):
    with caplog.at_level(logging.WARNING, logger="app.api.autorizacion"):
        respuesta = await enviar(crear_app(CLAVE), cabeceras)

    assert respuesta.status_code == 401
    assert respuesta.headers["WWW-Authenticate"] == "Bearer"
    assert respuesta.headers["Cache-Control"] == "no-store"
    assert respuesta.json() == {
        "error": "NO_AUTORIZADO",
        "mensaje": "Se requiere la clave de la ventanilla del Banco.",
    }
    assert "Intento no autorizado" in caplog.text
    assert CLAVE not in caplog.text
    assert "otra-clave-de-ventanilla" not in caplog.text


async def test_sin_clave_configurada_la_ventanilla_responde_503():
    respuesta = await enviar(crear_app(None), {"Authorization": f"Bearer {CLAVE}"})

    assert respuesta.status_code == 503
    assert respuesta.headers["Cache-Control"] == "no-store"
    assert respuesta.json()["error"] == "VENTANILLA_DESHABILITADA"
