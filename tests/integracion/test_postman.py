"""La colección de Postman cubre los escenarios del Banco y sus cuerpos cumplen el contrato."""

import json
from pathlib import Path

import pytest

from tests.integracion.contrato import esquema_del_cuerpo, validador

POSTMAN = Path(__file__).resolve().parents[2] / "postman"
COLECCION = POSTMAN / "banco.postman_collection.json"
ENTORNOS = {
    "local.postman_environment.json": "http://localhost:8080",
    "produccion.postman_environment.json": "https://banco-smr.kodicx.dev",
}
ESCENARIOS = {
    "Transferencia aprobada",
    "Depósito aprobado",
    "Retiro aprobado",
    "R01 cuenta origen inactiva",
    "R02 cuenta destino inactiva",
    "R03 fondos insuficientes",
    "R04 titular distinto",
    "R05 error técnico al aplicar movimientos",
    "R06 importe negativo",
    "Folio repetido devuelve el comprobante original",
    "JSON inválido",
}
VALORES_DE_EJEMPLO = {
    "{{folio}}": "RES-2026-000001",
    "{{folio_transferencia}}": "RES-2026-000001",
    "{{$isoTimestamp}}": "2026-11-26T17:48:14.123Z",
}


def peticiones() -> dict[str, dict]:
    coleccion = json.loads(COLECCION.read_text(encoding="utf-8"))
    return {item["name"]: item for item in coleccion["item"]}


def cuerpo_con_ejemplos(item: dict) -> str:
    cuerpo = item["request"]["body"]["raw"]
    for variable, valor in VALORES_DE_EJEMPLO.items():
        cuerpo = cuerpo.replace(variable, valor)
    return cuerpo


def test_la_coleccion_cubre_todos_los_escenarios():
    assert set(peticiones()) == ESCENARIOS


@pytest.mark.parametrize("nombre", sorted(ESCENARIOS))
def test_cada_escenario_comprueba_su_respuesta(nombre):
    eventos = peticiones()[nombre].get("event", [])
    pruebas = [e for e in eventos if e["listen"] == "test"]

    assert pruebas and "pm.test" in "\n".join(pruebas[0]["script"]["exec"])


@pytest.mark.parametrize("nombre", sorted(ESCENARIOS - {"JSON inválido"}))
def test_los_cuerpos_cumplen_soltransf(app, nombre):
    documento = app.openapi()
    cuerpo = json.loads(cuerpo_con_ejemplos(peticiones()[nombre]))

    validador(documento, esquema_del_cuerpo(documento)).validate(cuerpo)


def test_solo_el_folio_repetido_reutiliza_un_folio():
    usan_folio_fijo = {
        nombre
        for nombre, item in peticiones().items()
        if "{{folio_transferencia}}" in item["request"]["body"]["raw"]
    }

    assert usan_folio_fijo == {"Folio repetido devuelve el comprobante original"}


@pytest.mark.parametrize(("archivo", "url"), ENTORNOS.items())
def test_los_entornos_solo_traen_la_url_base(archivo, url):
    entorno = json.loads((POSTMAN / archivo).read_text(encoding="utf-8"))

    assert {v["key"]: v["value"] for v in entorno["values"]} == {"base_url": url}
