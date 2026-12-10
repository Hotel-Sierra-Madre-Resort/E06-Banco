from decimal import Decimal

from app.reinicio import reiniciar
from app.semilla import CUENTAS_DE_LA_SEMILLA, cargar_semilla
from tests.integracion.datos import MARIANA, contar, enviar, solicitud
from tests.integracion.test_semilla import (
    SALDOS_INICIALES,
    consultar,
    insertar_cliente,
    insertar_cuenta,
)

RECEPTORA_RES = "2047391856"


async def pagar_a_reservaciones(cliente, folio: str, importe: str) -> dict:
    respuesta = await enviar(
        cliente,
        solicitud(folio_solicitud=folio, cuenta_destino=RECEPTORA_RES, importe=Decimal(importe)),
    )
    return respuesta.json()


async def test_borra_el_historial_y_devuelve_los_saldos_iniciales(motor, cliente):
    await cargar_semilla(motor)
    assert (await pagar_a_reservaciones(cliente, "RES-2026-000001", "1500.00"))[
        "estatus"
    ] == "APROBADA"
    await pagar_a_reservaciones(cliente, "RES-2026-000002", "999999.00")

    resumen = await reiniciar(motor)

    assert resumen.transacciones_borradas == 2
    assert await contar(motor, "transaccion") == 0
    assert await contar(motor, "movimiento") == 0
    filas = await consultar(motor, "SELECT numero_cuenta, saldo FROM cuenta")
    assert dict(filas) == SALDOS_INICIALES
    assert {numero for numero, _, _ in resumen.cuentas} == set(CUENTAS_DE_LA_SEMILLA)


async def test_borra_cuentas_y_clientes_que_no_son_de_la_semilla_aunque_tengan_movimientos(
    motor, cliente
):
    await cargar_semilla(motor)
    id_lider = await insertar_cliente(motor, "FICGJA0000002", "Cristian Jair Alcantar Cienfuegos")
    await insertar_cuenta(motor, "6375920481", id_lider, "50000.00")
    id_externo = await insertar_cliente(motor, "XAXX010101000", "Cliente dado de alta aparte")
    await insertar_cuenta(motor, "1234567890", id_externo, "10.00")
    pago = await enviar(
        cliente,
        solicitud(
            cuenta_origen="6375920481",
            cuenta_destino="1846093572",
            titular_origen="Cristian Jair Alcantar Cienfuegos",
            importe=Decimal("1000.00"),
        ),
    )
    assert pago.json()["estatus"] == "APROBADA"

    await reiniciar(motor)

    numeros = {numero for (numero,) in await consultar(motor, "SELECT numero_cuenta FROM cuenta")}
    assert numeros == set(CUENTAS_DE_LA_SEMILLA)
    rfcs = {rfc for (rfc,) in await consultar(motor, "SELECT rfc FROM cliente")}
    assert {"FICGJA0000002", "XAXX010101000"}.isdisjoint(rfcs)


async def test_devuelve_a_su_titular_una_cuenta_de_la_semilla_que_cambio_de_cliente(motor):
    id_otro = await insertar_cliente(motor, "XAXX010101000", "Otro titular")
    await insertar_cuenta(motor, MARIANA, id_otro, "1.00")

    await reiniciar(motor)

    titulares = await consultar(
        motor,
        "SELECT nombre, saldo FROM cuenta JOIN cliente USING (id_cliente) "
        f"WHERE numero_cuenta = '{MARIANA}'",
    )
    assert [tuple(fila) for fila in titulares] == [("Mariana Salcido Ruiz", Decimal("100000.00"))]


async def test_el_primer_folio_despues_del_reinicio_es_el_000001(motor, cliente):
    await cargar_semilla(motor)
    for numero in range(1, 4):
        await pagar_a_reservaciones(cliente, f"RES-2026-00000{numero}", "10.00")

    await reiniciar(motor)
    comprobante = await pagar_a_reservaciones(cliente, "RES-2026-000010", "10.00")

    assert comprobante["folio_operacion"].endswith("-000001")


async def test_no_toca_el_catalogo_de_codigos_de_rechazo(motor):
    antes = await contar(motor, "codigo_rechazo")

    await reiniciar(motor)

    assert await contar(motor, "codigo_rechazo") == antes == 6


async def test_repetirlo_deja_la_base_igual(motor):
    await reiniciar(motor)
    primera = await consultar(motor, "SELECT numero_cuenta, id_cliente, saldo FROM cuenta")

    resumen = await reiniciar(motor)

    assert resumen.transacciones_borradas == 0
    segunda = await consultar(motor, "SELECT numero_cuenta, id_cliente, saldo FROM cuenta")
    assert sorted(segunda) == sorted(primera)
    assert await contar(motor, "transaccion") == 0
