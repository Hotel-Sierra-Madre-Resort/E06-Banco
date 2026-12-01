import asyncio
import logging
from decimal import Decimal

from tests.integracion.datos import (
    HOTEL,
    MARIANA,
    contar,
    enviar,
    movimientos,
    saldo,
    solicitud,
)


async def test_reenviar_un_folio_aprobado_devuelve_el_mismo_comprobante(cliente, cuentas_del_pr8):
    original = await enviar(cliente, solicitud())
    reenvio = await enviar(cliente, solicitud())

    assert reenvio.status_code == 200
    assert reenvio.text == original.text


async def test_reenviar_no_crea_registros_ni_cambia_saldos(cliente, motor, cuentas_del_pr8):
    await enviar(cliente, solicitud())
    await enviar(cliente, solicitud())

    assert await contar(motor, "transaccion") == 1
    assert len(await movimientos(motor)) == 2
    assert await saldo(motor, MARIANA) == Decimal("3350.00")
    assert await saldo(motor, HOTEL) == Decimal("16650.00")


async def test_reenviar_no_consume_folios_de_operacion(cliente, cuentas_del_pr8):
    await enviar(cliente, solicitud())
    await enviar(cliente, solicitud())
    siguiente = await enviar(
        cliente, solicitud(folio_solicitud="RES-2026-000002", importe=Decimal("1.00"))
    )

    assert siguiente.json()["folio_operacion"].endswith("-000002")


async def test_reenviar_no_compara_el_cuerpo_nuevo(cliente, motor, cuentas_del_pr8):
    original = await enviar(cliente, solicitud())
    distinto = await enviar(cliente, solicitud(importe=Decimal("1.00"), cuenta_destino=None))

    assert distinto.text == original.text
    assert await saldo(motor, MARIANA) == Decimal("3350.00")


async def test_reenviar_un_folio_rechazado_r06_devuelve_la_r06_aunque_venga_corregido(
    cliente, cuentas_del_pr8
):
    original = await enviar(cliente, solicitud(importe=Decimal("0")))
    corregido = await enviar(cliente, solicitud())

    assert corregido.json()["codigo_rechazo"] == "R06"
    assert corregido.text == original.text


async def test_reenviar_un_rechazo_por_cuentas_devuelve_el_original(cliente, cuentas_del_pr8):
    original = await enviar(cliente, solicitud(cuenta_origen="1111111111"))
    reenvio = await enviar(cliente, solicitud(cuenta_origen="1111111111"))

    assert original.json()["codigo_rechazo"] == "R01"
    assert reenvio.text == original.text


async def test_r06_con_cuenta_corta_se_registra_y_se_reenvia_sin_la_cuenta(cliente):
    original = await enviar(cliente, solicitud(cuenta_origen="35141268"))
    reenvio = await enviar(cliente, solicitud(cuenta_origen="35141268"))

    assert original.json()["cuenta_origen"] is None
    assert reenvio.text == original.text


async def test_solicitudes_sin_folio_no_se_consideran_repetidas(cliente, motor):
    await enviar(cliente, solicitud(folio_solicitud=None))
    await enviar(cliente, solicitud(folio_solicitud=None))

    assert await contar(motor, "transaccion") == 2


async def test_folio_enviado_por_otro_sistema_no_bloquea_al_sistema_duenio(
    cliente, motor, cuentas_del_pr8
):
    ajena = await enviar(cliente, solicitud(sistema_solicitante="VGS", importe=Decimal("1.00")))
    legitima = await enviar(cliente, solicitud())

    assert ajena.json()["codigo_rechazo"] == "R06"
    assert ajena.json()["folio_solicitud"] is None
    assert legitima.json()["estatus"] == "APROBADA"
    assert await saldo(motor, MARIANA) == Decimal("3350.00")


async def test_folio_vacio_no_se_comparte_entre_solicitudes(cliente, motor):
    primera = await enviar(cliente, solicitud(folio_solicitud="", importe=Decimal("5.00")))
    segunda = await enviar(cliente, solicitud(folio_solicitud="", importe=Decimal("7.00")))

    assert primera.json()["folio_operacion"] != segunda.json()["folio_operacion"]
    assert await contar(motor, "transaccion") == 2


async def test_envios_concurrentes_del_mismo_folio_se_procesan_una_vez(
    cliente, motor, cuentas_del_pr8, caplog
):
    respuestas = await asyncio.gather(*(enviar(cliente, solicitud()) for _ in range(10)))

    assert {respuesta.status_code for respuesta in respuestas} == {200}
    assert len({respuesta.text for respuesta in respuestas}) == 1
    assert respuestas[0].json()["estatus"] == "APROBADA"
    assert await contar(motor, "transaccion") == 1
    assert len(await movimientos(motor)) == 2
    assert await saldo(motor, MARIANA) == Decimal("3350.00")
    assert await saldo(motor, HOTEL) == Decimal("16650.00")
    assert not [registro for registro in caplog.records if registro.levelno >= logging.ERROR]


async def test_envios_concurrentes_de_una_r06_registran_una_sola(cliente, motor):
    respuestas = await asyncio.gather(
        *(enviar(cliente, solicitud(importe=Decimal("0"))) for _ in range(10))
    )

    assert len({respuesta.text for respuesta in respuestas}) == 1
    assert await contar(motor, "transaccion") == 1
