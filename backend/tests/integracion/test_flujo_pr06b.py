from decimal import Decimal

import pytest

from tests.integracion.datos import (
    HOTEL,
    LUIS,
    MARIANA,
    enviar,
    movimientos,
    saldo,
    solicitud,
    transaccion_guardada,
)

# --- aprobadas ---


async def test_transferencia_aprobada_carga_el_origen_y_abona_el_destino(
    cliente, motor, cuentas_del_pr8
):
    respuesta = await enviar(cliente, solicitud())

    comprobante = respuesta.json()
    assert respuesta.status_code == 200
    assert (comprobante["estatus"], comprobante["codigo_rechazo"]) == ("APROBADA", None)
    assert comprobante["tipo_operacion"] == "TRANSFERENCIA"
    assert await saldo(motor, MARIANA) == Decimal("3350.00")
    assert await saldo(motor, HOTEL) == Decimal("16650.00")


async def test_transferencia_registra_retiro_y_deposito_con_su_saldo_resultante(
    cliente, motor, cuentas_del_pr8
):
    await enviar(cliente, solicitud())

    assert await movimientos(motor) == [
        ("RETIRO", MARIANA, Decimal("16650.00"), Decimal("3350.00")),
        ("DEPOSITO", HOTEL, Decimal("16650.00"), Decimal("16650.00")),
    ]


async def test_aprobada_se_guarda_sin_codigo_de_rechazo(cliente, motor, cuentas_del_pr8):
    await enviar(cliente, solicitud())

    guardada = await transaccion_guardada(motor)
    assert (guardada.estatus, guardada.codigo_rechazo) == ("APROBADA", None)
    assert guardada.importe == Decimal("16650.00")


async def test_aprobada_responde_importe_con_dos_decimales_y_hora_de_hermosillo(
    cliente, cuentas_del_pr8
):
    respuesta = await enviar(cliente, solicitud())

    assert '"importe": 16650.00' in respuesta.text
    assert respuesta.json()["fecha_hora"].endswith("-07:00")


async def test_deposito_aprobado_abona_solo_a_la_cuenta_origen(cliente, motor, cuentas_del_pr8):
    respuesta = await enviar(cliente, solicitud(cuenta_destino=MARIANA, importe=Decimal("500.00")))

    assert respuesta.json()["tipo_operacion"] == "DEPOSITO"
    assert respuesta.json()["estatus"] == "APROBADA"
    assert await saldo(motor, MARIANA) == Decimal("20500.00")
    assert await saldo(motor, HOTEL) == Decimal("0.00")
    assert await movimientos(motor) == [
        ("DEPOSITO", MARIANA, Decimal("500.00"), Decimal("20500.00"))
    ]


async def test_retiro_aprobado_carga_solo_a_la_cuenta_origen(cliente, motor, cuentas_del_pr8):
    respuesta = await enviar(cliente, solicitud(cuenta_destino=None, importe=Decimal("1200.50")))

    assert respuesta.json()["tipo_operacion"] == "RETIRO"
    assert respuesta.json()["estatus"] == "APROBADA"
    assert respuesta.json()["cuenta_destino"] is None
    assert await saldo(motor, MARIANA) == Decimal("18799.50")
    assert await movimientos(motor) == [
        ("RETIRO", MARIANA, Decimal("1200.50"), Decimal("18799.50"))
    ]


async def test_retiro_por_todo_el_saldo_deja_la_cuenta_en_cero(cliente, motor, cuentas_del_pr8):
    respuesta = await enviar(cliente, solicitud(cuenta_destino="", importe=Decimal("20000.00")))

    assert respuesta.json()["estatus"] == "APROBADA"
    assert await saldo(motor, MARIANA) == Decimal("0.00")


async def test_titular_con_otra_capitalizacion_y_acentos_se_aprueba(cliente, cuentas_del_pr8):
    respuesta = await enviar(cliente, solicitud(titular_origen="  mariana  salcido ruíz "))

    assert respuesta.json()["estatus"] == "APROBADA"


# --- rechazadas entre cuentas reales ---

RECHAZOS = [
    pytest.param({"cuenta_origen": "1111111111"}, "R01", id="R01-origen-inexistente"),
    pytest.param({"cuenta_origen": "2222222222"}, "R01", id="R01-origen-inactiva"),
    pytest.param({"cuenta_destino": "9999999999"}, "R02", id="R02-destino-inexistente"),
    pytest.param({"cuenta_destino": "3333333333"}, "R02", id="R02-destino-inactivo"),
    pytest.param(
        {
            "cuenta_origen": LUIS,
            "titular_origen": "Luis Fernando Arce Molina",
            "importe": Decimal("3800.00"),
        },
        "R03",
        id="R03-fondos-insuficientes",
    ),
    pytest.param({"titular_origen": "Luis Fernando Arce Molina"}, "R04", id="R04-titular-distinto"),
    pytest.param({"importe": Decimal("-100.00")}, "R06", id="R06-importe-negativo"),
]


@pytest.fixture
async def cuentas_inactivas(crear_cuenta):
    await crear_cuenta("2222222222", estatus="INACTIVA")
    await crear_cuenta("3333333333", estatus="INACTIVA", titular="Hotel Inactivo")


@pytest.mark.parametrize(("cambios", "codigo"), RECHAZOS)
async def test_rechazo_responde_200_con_su_codigo(
    cliente, cuentas_del_pr8, cuentas_inactivas, cambios, codigo
):
    respuesta = await enviar(cliente, solicitud(**cambios))

    assert respuesta.status_code == 200
    assert (respuesta.json()["estatus"], respuesta.json()["codigo_rechazo"]) == (
        "RECHAZADA",
        codigo,
    )


@pytest.mark.parametrize(("cambios", "codigo"), RECHAZOS)
async def test_rechazo_no_toca_saldos_ni_crea_movimientos(
    cliente, motor, cuentas_del_pr8, cuentas_inactivas, cambios, codigo
):
    await enviar(cliente, solicitud(**cambios))

    assert await saldo(motor, MARIANA) == Decimal("20000.00")
    assert await saldo(motor, LUIS) == Decimal("3000.00")
    assert await saldo(motor, HOTEL) == Decimal("0.00")
    assert await movimientos(motor) == []


@pytest.mark.parametrize(("cambios", "codigo"), RECHAZOS)
async def test_rechazo_queda_registrado_con_su_codigo(
    cliente, motor, cuentas_del_pr8, cuentas_inactivas, cambios, codigo
):
    await enviar(cliente, solicitud(**cambios))

    guardada = await transaccion_guardada(motor)
    assert (guardada.estatus, guardada.codigo_rechazo) == ("RECHAZADA", codigo)
