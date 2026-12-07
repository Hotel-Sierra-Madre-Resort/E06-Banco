from typing import Any

import httpx
from fastapi import FastAPI
from jsonschema import Draft202012Validator
from referencing import Registry, Resource
from referencing.jsonschema import DRAFT202012

from tests.integracion.datos import URL

DOCUMENTO = "urn:openapi"
RUTA_DETALLE = f"{URL}/{{folio_operacion}}"
RUTA_SALUD = "/api/salud"
RUTA_RESUMEN = "/api/resumen"
RUTA_CUENTAS = "/api/cuentas"
RUTA_DETALLE_CUENTA = f"{RUTA_CUENTAS}/{{numero_cuenta}}"
RUTA_MOVIMIENTOS_CUENTA = f"{RUTA_CUENTAS}/{{numero_cuenta}}/movimientos"
RUTA_AJUSTES = "/api/ajustes"
RUTA_MOVIMIENTOS = "/api/movimientos"


def operacion(documento: dict[str, Any], ruta: str = URL, metodo: str = "post") -> dict[str, Any]:
    return documento["paths"][ruta][metodo]


def esquema_del_cuerpo(documento: dict[str, Any]) -> dict[str, Any]:
    return operacion(documento)["requestBody"]["content"]["application/json"]["schema"]


def esquema_de_respuesta(
    documento: dict[str, Any], estatus: int, ruta: str = URL, metodo: str = "post"
) -> dict[str, Any]:
    respuesta = operacion(documento, ruta, metodo)["responses"][str(estatus)]
    esquema = respuesta["content"]["application/json"]["schema"]
    if "$ref" in esquema:
        return {"$ref": DOCUMENTO + esquema["$ref"]}
    return esquema


def esquema_de_componente(nombre: str) -> dict[str, Any]:
    return {"$ref": f"{DOCUMENTO}#/components/schemas/{nombre}"}


def validador(documento: dict[str, Any], esquema: dict[str, Any]) -> Draft202012Validator:
    recurso = Resource.from_contents(documento, default_specification=DRAFT202012)
    return Draft202012Validator(esquema, registry=Registry().with_resource(DOCUMENTO, recurso))


def cliente_que_valida_el_contrato(app: FastAPI) -> httpx.AsyncClient:
    """Cliente de pruebas que valida cada respuesta del servicio contra el OpenAPI publicado."""
    documento = app.openapi()

    async def validar(respuesta: httpx.Response) -> None:
        metodo = respuesta.request.method
        ruta = respuesta.request.url.path
        if metodo == "POST" and ruta == URL:
            esquema = esquema_de_respuesta(documento, respuesta.status_code, URL, "post")
        elif metodo == "GET" and ruta == URL:
            esquema = esquema_de_respuesta(documento, respuesta.status_code, URL, "get")
        elif metodo == "GET" and ruta.startswith(f"{URL}/"):
            esquema = esquema_de_respuesta(documento, respuesta.status_code, RUTA_DETALLE, "get")
        elif metodo == "POST" and ruta == RUTA_AJUSTES and respuesta.status_code != 422:
            esquema = esquema_de_respuesta(documento, respuesta.status_code, RUTA_AJUSTES, "post")
        elif metodo == "GET" and ruta == RUTA_MOVIMIENTOS:
            esquema = esquema_de_respuesta(
                documento, respuesta.status_code, RUTA_MOVIMIENTOS, "get"
            )
        elif metodo == "GET" and ruta == RUTA_SALUD:
            esquema = esquema_de_respuesta(documento, respuesta.status_code, RUTA_SALUD, "get")
        elif metodo == "GET" and ruta == RUTA_RESUMEN:
            esquema = esquema_de_respuesta(documento, respuesta.status_code, RUTA_RESUMEN, "get")
        elif metodo == "GET" and ruta == RUTA_CUENTAS:
            esquema = esquema_de_respuesta(documento, respuesta.status_code, RUTA_CUENTAS, "get")
        elif (
            metodo == "GET"
            and ruta.startswith(f"{RUTA_CUENTAS}/")
            and ruta.endswith("/movimientos")
        ):
            esquema = esquema_de_respuesta(
                documento, respuesta.status_code, RUTA_MOVIMIENTOS_CUENTA, "get"
            )
        elif metodo == "GET" and ruta.startswith(f"{RUTA_CUENTAS}/"):
            esquema = esquema_de_respuesta(
                documento, respuesta.status_code, RUTA_DETALLE_CUENTA, "get"
            )
        else:
            return
        await respuesta.aread()
        validador(documento, esquema).validate(respuesta.json())

    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app),
        base_url="http://prueba",
        event_hooks={"response": [validar]},
    )
