import asyncio
import logging
from collections import Counter
from decimal import Decimal

import pytest

from app.configuracion import Configuracion
from app.main import crear_app
from tests.integracion.contrato import cliente_que_valida_el_contrato
from tests.integracion.datos import CLAVE_VENTANILLA as CLAVE
from tests.integracion.datos import (
    URL_AJUSTES,
    contar,
    movimientos,
    saldo,
    transaccion_guardada,
)
from tests.integracion.fallas import FALLAS, inyectar_falla_al_abonar

AUTORIZACION = {"Authorization": f"Bearer {CLAVE}"}
CUENTA = "7044102836"
TITULAR = "Regina Castañeda Olvera"


def ajuste(**cambios: object) -> dict[str, object]:
    return {
        "numero_cuenta": CUENTA,
        "tipo": "DEPOSITO",
        "importe": 500,
        "concepto": "Recarga de fondos para pruebas",
        **cambios,
    }


async def enviar_ajuste(cliente, cuerpo: object, cabeceras: dict[str, str] = AUTORIZACION):
    return await cliente.post(URL_AJUSTES, json=cuerpo, headers=cabeceras)


# --- aprobados ---


async def test_deposito_aprobado_abona_la_cuenta_y_responde_201(cliente, motor, crear_cuenta):
    await crear_cuenta(CUENTA, saldo="100.00", titular=TITULAR)

    respuesta = await enviar_ajuste(cliente, ajuste())

    assert respuesta.status_code == 201
    assert respuesta.headers["Cache-Control"] == "no-store"
    comprobante = respuesta.json()
    assert (comprobante["estatus"], comprobante["codigo_rechazo"]) == ("APROBADA", None)
    assert comprobante["tipo_operacion"] == "DEPOSITO"
    assert (comprobante["cuenta_origen"], comprobante["cuenta_destino"]) == (CUENTA, CUENTA)
    assert comprobante["titular_origen"] == TITULAR
    assert comprobante["concepto"] == "Recarga de fondos para pruebas"
    assert comprobante["movimientos"] == [
        {
            "tipo_movimiento": "DEPOSITO",
            "numero_cuenta": CUENTA,
            "importe": 500.0,
            "saldo_resultante": 600.0,
        }
    ]
    assert await saldo(motor, CUENTA) == Decimal("600.00")


@pytest.mark.parametrize("importe", [1, 1.0, "1"])
async def test_el_comprobante_escribe_importes_con_dos_decimales(cliente, crear_cuenta, importe):
    await crear_cuenta(CUENTA, saldo="100.00", titular=TITULAR)

    respuesta = await enviar_ajuste(cliente, ajuste(importe=importe))

    assert '"importe": 1.00,' in respuesta.text
    assert '"saldo_resultante": 101.00' in respuesta.text


async def test_el_ajuste_queda_a_nombre_del_banco_con_folio_bco(cliente, motor, crear_cuenta):
    await crear_cuenta(CUENTA, titular=TITULAR)

    comprobante = (await enviar_ajuste(cliente, ajuste())).json()

    numero = comprobante["folio_operacion"].removeprefix("OP-")
    assert comprobante["sistema_solicitante"] == "BCO"
    assert comprobante["folio_solicitud"] == f"BCO-{numero}"
    guardada = await transaccion_guardada(motor)
    assert (guardada.sistema_solicitante, guardada.folio_solicitud) == ("BCO", f"BCO-{numero}")
    assert guardada.fecha_hora_solicitud == guardada.fecha_hora


async def test_retiro_aprobado_carga_la_cuenta(cliente, motor, crear_cuenta):
    await crear_cuenta(CUENTA, saldo="1000.00", titular=TITULAR)

    respuesta = await enviar_ajuste(cliente, ajuste(tipo="RETIRO", importe="250.50"))

    assert respuesta.status_code == 201
    comprobante = respuesta.json()
    assert (comprobante["tipo_operacion"], comprobante["cuenta_destino"]) == ("RETIRO", None)
    assert await saldo(motor, CUENTA) == Decimal("749.50")
    assert await movimientos(motor) == [("RETIRO", CUENTA, Decimal("250.50"), Decimal("749.50"))]


async def test_ajustes_seguidos_reciben_folios_distintos(cliente, crear_cuenta):
    await crear_cuenta(CUENTA, titular=TITULAR)

    primero = (await enviar_ajuste(cliente, ajuste())).json()
    segundo = (await enviar_ajuste(cliente, ajuste())).json()

    assert primero["folio_solicitud"] != segundo["folio_solicitud"]


# --- rechazos registrados ---


async def test_retiro_sin_fondos_queda_rechazado_r03_sin_tocar_el_saldo(
    cliente, motor, crear_cuenta
):
    await crear_cuenta(CUENTA, saldo="1000.00", titular=TITULAR)

    respuesta = await enviar_ajuste(cliente, ajuste(tipo="RETIRO", importe="1000.01"))

    assert respuesta.status_code == 201
    comprobante = respuesta.json()
    assert (comprobante["estatus"], comprobante["codigo_rechazo"]) == ("RECHAZADA", "R03")
    assert comprobante["motivo_rechazo"]
    assert comprobante["movimientos"] == []
    assert await saldo(motor, CUENTA) == Decimal("1000.00")
    assert await contar(motor, "transaccion") == 1


async def test_cuenta_inactiva_queda_rechazada_r01(cliente, motor, crear_cuenta):
    await crear_cuenta(CUENTA, saldo="1000.00", titular=TITULAR, estatus="INACTIVA")

    respuesta = await enviar_ajuste(cliente, ajuste())

    assert respuesta.status_code == 201
    assert respuesta.json()["codigo_rechazo"] == "R01"
    assert await saldo(motor, CUENTA) == Decimal("1000.00")


@pytest.mark.parametrize("falla", FALLAS)
async def test_error_tecnico_queda_como_r05_sin_tocar_el_saldo(
    app, cliente, motor, crear_cuenta, falla
):
    await crear_cuenta(CUENTA, saldo="100.00", titular=TITULAR)
    inyectar_falla_al_abonar(app, falla)

    respuesta = await enviar_ajuste(cliente, ajuste())

    assert respuesta.status_code == 201
    comprobante = respuesta.json()
    assert (comprobante["estatus"], comprobante["codigo_rechazo"]) == ("RECHAZADA", "R05")
    assert comprobante["folio_solicitud"] == f"BCO-{comprobante['folio_operacion'][3:]}"
    assert comprobante["titular_origen"] == TITULAR
    assert comprobante["motivo_rechazo"]
    assert await saldo(motor, CUENTA) == Decimal("100.00")
    assert await movimientos(motor) == []


async def test_retiros_concurrentes_nunca_dejan_saldo_negativo(cliente, motor, crear_cuenta):
    await crear_cuenta(CUENTA, saldo="1000.00", titular=TITULAR)

    respuestas = await asyncio.gather(
        *(enviar_ajuste(cliente, ajuste(tipo="RETIRO", importe=300)) for _ in range(10))
    )

    resultados = Counter(r.json()["codigo_rechazo"] or r.json()["estatus"] for r in respuestas)
    assert resultados == {"APROBADA": 3, "R03": 7}
    assert await saldo(motor, CUENTA) == Decimal("100.00")


# --- sin registro ---


async def test_cuenta_inexistente_responde_404_sin_registrar(cliente, motor):
    respuesta = await enviar_ajuste(cliente, ajuste())

    assert respuesta.status_code == 404
    assert respuesta.json()["error"] == "CUENTA_NO_ENCONTRADA"
    assert await contar(motor, "transaccion") == 0


@pytest.mark.parametrize(
    "cuerpo",
    [
        ajuste(numero_cuenta="123"),
        ajuste(numero_cuenta="70441028ab"),
        ajuste(tipo="TRANSFERENCIA"),
        ajuste(importe=0),
        ajuste(importe=-1),
        ajuste(importe="10.555"),
        ajuste(importe="10000000000.00"),
        ajuste(importe="abc"),
        ajuste(concepto=""),
        ajuste(concepto="   "),
        ajuste(concepto="x" * 101),
        ajuste(concepto="con\x00nulo"),
        ajuste(extra="campo"),
        {"numero_cuenta": CUENTA, "tipo": "DEPOSITO", "importe": 500},
        [ajuste()],
    ],
)
async def test_datos_invalidos_responden_422_sin_registrar(cliente, motor, crear_cuenta, cuerpo):
    await crear_cuenta(CUENTA, titular=TITULAR)

    respuesta = await enviar_ajuste(cliente, cuerpo)

    assert respuesta.status_code == 422
    assert await contar(motor, "transaccion") == 0


async def test_sin_clave_responde_401_antes_de_validar_el_cuerpo(cliente, motor, crear_cuenta):
    await crear_cuenta(CUENTA, titular=TITULAR)

    respuesta = await enviar_ajuste(cliente, {"cualquier": "cosa"}, cabeceras={})

    assert respuesta.status_code == 401
    assert respuesta.json()["error"] == "NO_AUTORIZADO"
    assert await contar(motor, "transaccion") == 0


async def test_clave_erronea_responde_401_sin_registrar(cliente, motor, crear_cuenta):
    await crear_cuenta(CUENTA, saldo="100.00", titular=TITULAR)

    respuesta = await enviar_ajuste(
        cliente, ajuste(), cabeceras={"Authorization": f"Bearer {CLAVE}x"}
    )

    assert respuesta.status_code == 401
    assert await saldo(motor, CUENTA) == Decimal("100.00")


async def test_sin_clave_configurada_responde_503(crear_app_de_pruebas, motor, crear_cuenta):
    await crear_cuenta(CUENTA, titular=TITULAR)
    app = crear_app_de_pruebas(clave_ventanilla=None)
    async with cliente_que_valida_el_contrato(app) as cliente:
        respuesta = await enviar_ajuste(cliente, ajuste())

    assert respuesta.status_code == 503
    assert respuesta.json()["error"] == "VENTANILLA_DESHABILITADA"
    assert await contar(motor, "transaccion") == 0


async def test_bd_caida_responde_503_sin_exponer_el_error():
    sin_bd = Configuracion(
        _env_file=None,
        url_bd="postgresql+asyncpg://banco:clave@127.0.0.1:1/banco_pruebas",
        clave_ventanilla=CLAVE,
    )
    app = crear_app(sin_bd)
    try:
        async with cliente_que_valida_el_contrato(app) as cliente:
            respuesta = await enviar_ajuste(cliente, ajuste())
    finally:
        await app.state.motor.dispose()

    assert respuesta.status_code == 503
    assert respuesta.json()["error"] == "SERVICIO_NO_DISPONIBLE"


async def test_el_ajuste_no_notifica_a_gee(crear_app_de_pruebas, crear_cuenta):
    class NotificadorEspia:
        def __init__(self) -> None:
            self.comprobantes: list[object] = []

        async def notificar(self, comprobante: object) -> None:
            self.comprobantes.append(comprobante)

        async def cerrar(self) -> None:
            pass

    app = crear_app_de_pruebas()
    espia = NotificadorEspia()
    app.state.notificador_gee = espia
    await crear_cuenta(CUENTA, titular=TITULAR)
    async with cliente_que_valida_el_contrato(app) as cliente:
        respuesta = await enviar_ajuste(cliente, ajuste())

    assert respuesta.status_code == 201
    assert espia.comprobantes == []


async def test_el_openapi_pide_la_clave_bearer(app):
    operacion = app.openapi()["paths"][URL_AJUSTES]["post"]

    assert operacion["operationId"] == "registrarAjuste"
    assert operacion["security"] == [{"HTTPBearer": []}]
    assert {"201", "401", "404", "422", "503"} <= set(operacion["responses"])


async def test_no_ajusta_cuentas_ocultas(cliente, motor, crear_cuenta):
    await crear_cuenta(CUENTA, saldo="100.00", titular=TITULAR, visible_en_consultas=False)

    respuesta = await enviar_ajuste(cliente, ajuste())

    assert respuesta.status_code == 404
    assert respuesta.headers["Cache-Control"] == "no-store"
    assert respuesta.json()["error"] == "CUENTA_NO_ENCONTRADA"
    assert await contar(motor, "transaccion") == 0


async def test_desbordamiento_de_saldo_en_ajuste_responde_r05(cliente, motor, crear_cuenta):
    await crear_cuenta(CUENTA, saldo="9999999999.00", titular=TITULAR)

    respuesta = await enviar_ajuste(cliente, ajuste(importe=500))

    assert respuesta.status_code == 201
    cuerpo = respuesta.json()
    assert (cuerpo["estatus"], cuerpo["codigo_rechazo"]) == ("RECHAZADA", "R05")
    assert cuerpo["movimientos"] == []
    assert await saldo(motor, CUENTA) == Decimal("9999999999.00")


async def test_ajuste_registra_evento_estructurado_sin_exponer_la_clave(
    cliente, crear_cuenta, caplog
):
    await crear_cuenta(CUENTA, saldo="100.00", titular=TITULAR)

    with caplog.at_level(logging.INFO, logger="app.api.ajustes"):
        respuesta = await enviar_ajuste(cliente, ajuste())

    assert respuesta.status_code == 201
    cuerpo = respuesta.json()
    assert cuerpo["folio_operacion"] in caplog.text
    assert CUENTA in caplog.text
    assert "APROBADA" in caplog.text
    assert CLAVE not in caplog.text
