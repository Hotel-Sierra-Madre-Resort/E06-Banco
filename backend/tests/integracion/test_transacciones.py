import json
import re
from datetime import datetime, timedelta

import pytest

from app.dominio import ZONA_HORARIA
from tests.integracion.datos import (
    MARIANA,
    URL,
    ajustar_como_banco,
    contar,
    transaccion_guardada,
)


def solicitud_r06(**cambios: object) -> dict[str, object]:
    return {
        "folio_solicitud": "VST-2026-000001",
        "sistema_solicitante": "VST",
        "fecha_hora": "2026-11-18T18:26:39-07:00",
        "cuenta_origen": "1193833789",
        "cuenta_destino": "5520190034",
        "titular_origen": "Titular pendiente VST 1",
        "importe": 0,
        "concepto": "Pago de visita guiada",
        **cambios,
    }


# --- 400 JSON_INVALIDO ---


@pytest.mark.parametrize(
    "cuerpo",
    [
        b"no json",
        b"",
        b'{"importe": 0',
        b"\xff\xfe\x00",
        b"[]",
        b'"texto"',
        b"42",
        b"null",
        b"1" * 5000,
        b"[" * 100_000,
    ],
    ids=[
        "texto",
        "vacio",
        "truncado",
        "utf8-invalido",
        "arreglo",
        "cadena",
        "numero",
        "null",
        "entero-enorme",
        "muy-anidado",
    ],
)
async def test_cuerpo_que_no_es_un_objeto_json_responde_400_sin_registrar(cliente, motor, cuerpo):
    respuesta = await cliente.post(URL, content=cuerpo)

    assert respuesta.status_code == 400
    assert respuesta.json()["error"] == "JSON_INVALIDO"
    assert respuesta.json()["mensaje"]
    assert await contar(motor, "transaccion") == 0


# --- R06 registrada ---


async def test_importe_cero_responde_200_rechazada_r06(cliente):
    respuesta = await cliente.post(URL, json=solicitud_r06())

    assert respuesta.status_code == 200
    comprobante = respuesta.json()
    assert comprobante["estatus"] == "RECHAZADA"
    assert comprobante["codigo_rechazo"] == "R06"
    assert comprobante["folio_solicitud"] == "VST-2026-000001"
    assert comprobante["tipo_operacion"] == "TRANSFERENCIA"
    assert comprobante["cuenta_origen"] == "1193833789"
    assert comprobante["cuenta_destino"] == "5520190034"
    assert comprobante["importe"] == 0


async def test_r06_registra_la_transaccion_sin_movimientos(cliente, motor):
    await cliente.post(URL, json=solicitud_r06())

    assert await contar(motor, "transaccion") == 1
    assert await contar(motor, "movimiento") == 0


async def test_r06_guarda_los_campos_capturados(cliente, motor):
    await cliente.post(URL, json=solicitud_r06(sistema_solicitante="XXX"))

    fila = await transaccion_guardada(motor)

    assert fila.folio_solicitud is None
    assert fila.sistema_solicitante is None
    assert fila.fecha_hora_solicitud == datetime(2026, 11, 18, 18, 26, 39)
    assert fila.concepto == "Pago de visita guiada"
    assert (fila.estatus, fila.codigo_rechazo) == ("RECHAZADA", "R06")


@pytest.mark.parametrize(
    ("sistema", "folio"),
    [("BCO", "BCO-2026-000001"), ("RES", "BCO-2026-000001"), ("BCO", "RES-2026-000001")],
)
async def test_el_banco_no_es_un_sistema_solicitante_de_la_api(cliente, motor, sistema, folio):
    respuesta = await cliente.post(
        URL,
        json=solicitud_r06(importe=100, sistema_solicitante=sistema, folio_solicitud=folio),
    )

    assert respuesta.status_code == 200
    assert respuesta.json()["codigo_rechazo"] == "R06"
    fila = await transaccion_guardada(motor)
    assert (fila.sistema_solicitante, fila.folio_solicitud) == (
        None if sistema == "BCO" else sistema,
        None,
    )


async def test_folio_de_ajuste_bco_no_se_reutiliza_por_idempotencia(cliente, motor, crear_cuenta):
    await crear_cuenta(MARIANA, saldo="1000.00")
    respuesta_ajuste = await ajustar_como_banco(cliente, MARIANA, "DEPOSITO", "100.00")
    assert respuesta_ajuste.status_code == 201
    ajuste = respuesta_ajuste.json()
    folio_bco = ajuste["folio_solicitud"]

    for sistema in ("BCO", "RES"):
        respuesta = await cliente.post(
            URL,
            json=solicitud_r06(importe=50, sistema_solicitante=sistema, folio_solicitud=folio_bco),
        )
        assert respuesta.status_code == 200
        cuerpo = respuesta.json()
        assert cuerpo["estatus"] == "RECHAZADA"
        assert cuerpo["codigo_rechazo"] == "R06"
        assert cuerpo["folio_operacion"] != ajuste["folio_operacion"]

    assert await contar(motor, "transaccion") == 3


async def test_importe_va_como_numero_con_dos_decimales(cliente):
    respuesta = await cliente.post(URL, json=solicitud_r06())

    assert '"importe": 0.00' in respuesta.text


async def test_importe_con_punto_decimal_se_lee_sin_pasar_por_float(cliente):
    cuerpo = json.dumps(solicitud_r06()).replace('"importe": 0', '"importe": 0.00')

    respuesta = await cliente.post(URL, content=cuerpo)

    assert respuesta.json()["codigo_rechazo"] == "R06"
    assert '"importe": 0.00' in respuesta.text


async def test_folio_operacion_tiene_el_formato_y_el_anio_de_procesamiento(cliente):
    comprobante = (await cliente.post(URL, json=solicitud_r06())).json()

    anio = datetime.fromisoformat(comprobante["fecha_hora"]).year
    assert re.fullmatch(rf"OP-{anio}-[0-9]{{6}}", comprobante["folio_operacion"])


async def test_folios_de_operacion_son_consecutivos(cliente):
    primero = (await cliente.post(URL, json=solicitud_r06())).json()
    segundo = (
        await cliente.post(URL, json=solicitud_r06(folio_solicitud="VST-2026-000002"))
    ).json()

    assert primero["folio_operacion"].endswith("-000001")
    assert segundo["folio_operacion"].endswith("-000002")


async def test_fecha_hora_es_la_de_procesamiento_en_hermosillo(cliente):
    comprobante = (await cliente.post(URL, json=solicitud_r06())).json()

    procesada = datetime.fromisoformat(comprobante["fecha_hora"])
    assert comprobante["fecha_hora"].endswith("-07:00")
    assert procesada.microsecond == 0
    assert abs(datetime.now(ZONA_HORARIA) - procesada) < timedelta(minutes=1)


async def test_objeto_vacio_responde_r06_con_campos_nulos_y_tipo_retiro(cliente):
    respuesta = await cliente.post(URL, json={})

    comprobante = respuesta.json()
    assert respuesta.status_code == 200
    assert comprobante["codigo_rechazo"] == "R06"
    assert comprobante["tipo_operacion"] == "RETIRO"
    assert comprobante["folio_solicitud"] is None
    assert comprobante["cuenta_origen"] is None
    assert comprobante["cuenta_destino"] is None
    assert comprobante["importe"] is None


@pytest.mark.parametrize("importe", [b"1e99999999999999999999", b"1e-99999999999999999999"])
async def test_importe_con_exponente_fuera_de_rango_es_r06_y_no_error(cliente, motor, importe):
    respuesta = await cliente.post(URL, content=b'{"importe": ' + importe + b"}")

    assert respuesta.status_code == 200
    assert respuesta.json()["codigo_rechazo"] == "R06"
    assert respuesta.json()["importe"] is None
    assert await contar(motor, "transaccion") == 1


async def test_tipos_de_dato_incorrectos_no_producen_422(cliente):
    respuesta = await cliente.post(
        URL, json={"importe": "abc", "cuenta_origen": 5, "fecha_hora": [], "concepto": {}}
    )

    assert respuesta.status_code == 200
    assert respuesta.json()["codigo_rechazo"] == "R06"
