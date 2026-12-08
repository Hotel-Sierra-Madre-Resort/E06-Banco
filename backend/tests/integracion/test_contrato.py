"""El esquema publicado en /openapi.json acepta y rechaza lo mismo que el contrato del Pr8."""

import json
import re
from pathlib import Path

import pytest

from app.dominio import SistemaSolicitante
from tests.integracion.contrato import (
    esquema_de_componente,
    esquema_de_respuesta,
    esquema_del_cuerpo,
    operacion,
    validador,
)

RAIZ = Path(__file__).resolve().parents[3]

SOLTRANSF_TRANSFERENCIA = {
    "folio_solicitud": "RES-2026-000001",
    "sistema_solicitante": "RES",
    "fecha_hora": "2026-11-15T09:04:12-07:00",
    "cuenta_origen": "3514126802",
    "cuenta_destino": "8103021410",
    "titular_origen": "Mariana Salcido Ruiz",
    "importe": 16650.00,
    "concepto": "Pago reservación SMR-2026-00142",
}

EDOTRANSF_APROBADA = {
    "folio_operacion": "OP-2026-000001",
    "folio_solicitud": "RES-2026-000001",
    "fecha_hora": "2026-11-15T09:04:12-07:00",
    "tipo_operacion": "TRANSFERENCIA",
    "cuenta_origen": "3514126802",
    "cuenta_destino": "8103021410",
    "importe": 16650.00,
    "estatus": "APROBADA",
    "codigo_rechazo": None,
}

EDOTRANSF_R06 = {
    "folio_operacion": "OP-2026-000009",
    "folio_solicitud": "VST-2026-000001",
    "fecha_hora": "2026-11-18T18:26:40-07:00",
    "tipo_operacion": "TRANSFERENCIA",
    "cuenta_origen": "1193833789",
    "cuenta_destino": "5520190034",
    "importe": 0.00,
    "estatus": "RECHAZADA",
    "codigo_rechazo": "R06",
}


@pytest.fixture
def documento(app):
    return app.openapi()


@pytest.fixture
def soltransf(documento):
    return validador(documento, esquema_del_cuerpo(documento))


@pytest.fixture
def edotransf(documento):
    return validador(documento, esquema_de_respuesta(documento, 200))


# --- /docs ---


def test_publica_soltransf_como_cuerpo_con_los_ejemplos_del_contrato(documento, soltransf):
    cuerpo = operacion(documento)["requestBody"]
    ejemplos = cuerpo["content"]["application/json"]["examples"]

    assert cuerpo["required"] is True
    assert set(ejemplos) == {"transferencia", "fondos_insuficientes"}
    assert ejemplos["transferencia"]["value"] == SOLTRANSF_TRANSFERENCIA
    for ejemplo in ejemplos.values():
        soltransf.validate(ejemplo["value"])


def test_publica_edotransf_para_200_y_error_para_400_429_y_503_sin_422(documento):
    respuestas = operacion(documento)["responses"]

    assert operacion(documento)["operationId"] == "procesarTransaccion"
    assert set(respuestas) == {"200", "400", "429", "503"}
    assert esquema_de_respuesta(documento, 200) == esquema_de_componente("EdoTransf")
    assert esquema_de_respuesta(documento, 400) == esquema_de_componente("Error")
    assert esquema_de_respuesta(documento, 429) == esquema_de_componente("Error")
    assert esquema_de_respuesta(documento, 503) == esquema_de_componente("Error")


def cuerpo_que_responde_nginx(estatus: int) -> dict:
    texto = (RAIZ / "nginx" / "proxy-api.conf").read_text(encoding="utf-8")
    coincidencia = re.search(rf"return {estatus} '(.+)';", texto)
    assert coincidencia, f"proxy-api.conf no responde {estatus} con cuerpo"
    return json.loads(coincidencia.group(1))


@pytest.mark.parametrize(
    ("estatus", "error"), [(429, "DEMASIADAS_SOLICITUDES"), (503, "SERVICIO_NO_DISPONIBLE")]
)
def test_lo_que_responde_nginx_por_su_cuenta_valida_contra_error(documento, estatus, error):
    cuerpo = cuerpo_que_responde_nginx(estatus)

    validador(documento, esquema_de_respuesta(documento, estatus)).validate(cuerpo)
    assert cuerpo["error"] == error


def test_nginx_responde_503_en_json_cuando_la_api_no_contesta_en_cada_ruta():
    texto = (RAIZ / "nginx" / "proxy-api.conf").read_text(encoding="utf-8")

    # Un location con su propio error_page no hereda los del server: van en cada ruta hacia la API.
    assert texto.count("error_page 502 504 = @servicio_no_disponible;") == 4


def test_los_ajustes_tienen_su_propio_limite_de_tasa():
    texto = (RAIZ / "nginx" / "proxy-api.conf").read_text(encoding="utf-8")
    bloque = texto.split("location ~ ^/api/ajustes/?$ {", 1)[1].split("\n}", 1)[0]
    bloque_api = texto.split("location /api/ {", 1)[1].split("\n}", 1)[0]
    bloque_docs = texto.split("location ~ ^/(docs|redoc|openapi\\.json)$ {", 1)[1].split("\n}", 1)[
        0
    ]

    assert "limit_req zone=ajustes burst=5 nodelay;" in bloque
    assert "limit_req zone=transacciones" not in bloque
    assert "limit_req zone=consultas burst=40 nodelay;" in bloque
    assert "error_page 429 = @demasiadas_solicitudes;" in bloque
    assert "limit_req zone=general burst=40 nodelay;" in bloque_api
    assert "limit_req zone=general burst=40 nodelay;" in bloque_docs
    assert "error_page 429 = @demasiadas_solicitudes;" in bloque_docs


@pytest.mark.parametrize("configuracion", ["local.conf", "produccion.conf"])
def test_local_y_produccion_usan_el_mismo_proxy_y_limite(configuracion):
    texto = (RAIZ / "nginx" / configuracion).read_text(encoding="utf-8")

    assert "include /etc/nginx/proxy-api.conf;" in texto
    assert "map $remote_addr $ip_limite" in texto
    assert "map $request_method $clave_limite_post" in texto
    assert "POST $ip_limite;" in texto
    assert "limit_req_zone $clave_limite_post zone=transacciones" in texto
    assert "limit_req_zone $clave_limite_post zone=ajustes:10m rate=5r/m;" in texto
    assert "map $request_method $clave_limite_consultas" in texto
    assert "GET $ip_limite;" in texto
    assert "limit_req_zone $clave_limite_consultas zone=consultas" in texto
    assert "limit_req_zone $ip_limite zone=general:10m rate=20r/s;" in texto


def test_vps_incluye_cabeceras_de_seguridad():
    texto = (RAIZ / "nginx" / "vps" / "banco-smr.kodicx.dev.conf").read_text(encoding="utf-8")

    assert 'add_header X-Frame-Options "DENY" always;' in texto
    assert 'add_header Referrer-Policy "no-referrer" always;' in texto
    assert "Permissions-Policy" in texto
    assert "Content-Security-Policy" in texto
    assert "frame-ancestors 'none'" in texto


# --- SolTransf ---


@pytest.mark.parametrize(
    "campo",
    [
        "folio_solicitud",
        "sistema_solicitante",
        "fecha_hora",
        "cuenta_origen",
        "titular_origen",
        "importe",
    ],
)
def test_soltransf_exige_los_campos_obligatorios(soltransf, campo):
    solicitud = {k: v for k, v in SOLTRANSF_TRANSFERENCIA.items() if k != campo}

    assert not soltransf.is_valid(solicitud)


def test_soltransf_admite_destino_nulo_o_ausente_y_concepto_ausente(soltransf):
    sin_opcionales = {
        k: v for k, v in SOLTRANSF_TRANSFERENCIA.items() if k not in ("cuenta_destino", "concepto")
    }

    soltransf.validate(sin_opcionales)
    soltransf.validate({**SOLTRANSF_TRANSFERENCIA, "cuenta_destino": None})


@pytest.mark.parametrize(
    ("campo", "valor"),
    [
        ("folio_solicitud", "RES-2026-1"),
        ("folio_solicitud", "XXX-2026-000001"),
        ("sistema_solicitante", "XXX"),
        ("fecha_hora", None),
        ("cuenta_origen", "351412680"),
        ("cuenta_origen", None),
        ("cuenta_destino", "81030214101"),
        ("titular_origen", "M" * 121),
        ("importe", "16650.00"),
        ("concepto", "C" * 101),
    ],
)
def test_soltransf_rechaza_lo_que_el_contrato_no_admite(soltransf, campo, valor):
    assert not soltransf.is_valid({**SOLTRANSF_TRANSFERENCIA, campo: valor})


# --- EdoTransf ---


def test_edotransf_admite_los_ejemplos_del_contrato(edotransf):
    edotransf.validate(EDOTRANSF_APROBADA)
    edotransf.validate(EDOTRANSF_R06)


@pytest.mark.parametrize("campo", list(EDOTRANSF_APROBADA))
def test_edotransf_exige_todos_sus_campos(edotransf, campo):
    comprobante = {k: v for k, v in EDOTRANSF_APROBADA.items() if k != campo}

    assert not edotransf.is_valid(comprobante)


@pytest.mark.parametrize(
    ("campo", "admite_null"),
    [
        ("folio_operacion", False),
        ("folio_solicitud", True),
        ("fecha_hora", False),
        ("tipo_operacion", False),
        ("cuenta_origen", True),
        ("cuenta_destino", True),
        ("importe", True),
        ("estatus", False),
        ("codigo_rechazo", True),
    ],
)
def test_edotransf_admite_null_solo_donde_el_contrato_lo_permite(edotransf, campo, admite_null):
    assert edotransf.is_valid({**EDOTRANSF_R06, campo: None}) is admite_null


@pytest.mark.parametrize(
    ("campo", "valor"),
    [
        ("folio_operacion", "OP-26-1"),
        ("folio_solicitud", "RES-2026-0000000000001"),
        ("tipo_operacion", "PAGO"),
        ("cuenta_origen", "35141268"),
        ("cuenta_destino", "810302141a"),
        ("importe", "0.00"),
        ("estatus", "PENDIENTE"),
        ("codigo_rechazo", "R07"),
    ],
)
def test_edotransf_rechaza_lo_que_el_contrato_no_admite(edotransf, campo, valor):
    assert not edotransf.is_valid({**EDOTRANSF_R06, campo: valor})


@pytest.mark.parametrize("codigo", ["R01", "R02", "R03", "R04", "R05", "R06"])
def test_edotransf_admite_cada_codigo_de_rechazo(edotransf, codigo):
    edotransf.validate({**EDOTRANSF_R06, "codigo_rechazo": codigo})


# --- Error ---


def test_error_exige_error_y_mensaje(documento):
    error = validador(documento, esquema_de_componente("Error"))

    error.validate({"error": "JSON_INVALIDO", "mensaje": "El cuerpo no es JSON."})
    assert not error.is_valid({"error": "JSON_INVALIDO"})
    assert not error.is_valid({"mensaje": "El cuerpo no es JSON."})


def test_soltransf_solo_admite_los_ocho_sistemas_y_las_consultas_tambien_al_banco(documento):
    ocho = [sistema.value for sistema in SistemaSolicitante]
    cuerpo = esquema_del_cuerpo(documento)
    filtro = next(
        parametro
        for parametro in operacion(documento, "/api/transacciones", "get")["parameters"]
        if parametro["name"] == "sistema_solicitante"
    )
    (referencia,) = [opcion["$ref"] for opcion in filtro["schema"]["anyOf"] if "$ref" in opcion]
    enum_del_filtro = documento["components"]["schemas"][referencia.rsplit("/", 1)[1]]["enum"]

    assert cuerpo["properties"]["sistema_solicitante"]["enum"] == ocho
    assert enum_del_filtro == [*ocho, "BCO"]
