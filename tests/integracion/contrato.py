from typing import Any

import httpx
from fastapi import FastAPI
from jsonschema import Draft202012Validator
from referencing import Registry, Resource
from referencing.jsonschema import DRAFT202012

from tests.integracion.datos import URL

DOCUMENTO = "urn:openapi"


def operacion(documento: dict[str, Any]) -> dict[str, Any]:
    return documento["paths"][URL]["post"]


def esquema_del_cuerpo(documento: dict[str, Any]) -> dict[str, Any]:
    return operacion(documento)["requestBody"]["content"]["application/json"]["schema"]


def esquema_de_respuesta(documento: dict[str, Any], estatus: int) -> dict[str, Any]:
    respuesta = operacion(documento)["responses"][str(estatus)]
    return {"$ref": DOCUMENTO + respuesta["content"]["application/json"]["schema"]["$ref"]}


def esquema_de_componente(nombre: str) -> dict[str, Any]:
    return {"$ref": f"{DOCUMENTO}#/components/schemas/{nombre}"}


def validador(documento: dict[str, Any], esquema: dict[str, Any]) -> Draft202012Validator:
    recurso = Resource.from_contents(documento, default_specification=DRAFT202012)
    return Draft202012Validator(esquema, registry=Registry().with_resource(DOCUMENTO, recurso))


def cliente_que_valida_el_contrato(app: FastAPI) -> httpx.AsyncClient:
    """Cliente de pruebas que valida cada respuesta del endpoint contra el OpenAPI publicado."""
    documento = app.openapi()

    async def validar(respuesta: httpx.Response) -> None:
        if respuesta.request.method == "POST" and respuesta.request.url.path == URL:
            await respuesta.aread()
            esquema = esquema_de_respuesta(documento, respuesta.status_code)
            validador(documento, esquema).validate(respuesta.json())

    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://prueba",
        event_hooks={"response": [validar]},
    )
