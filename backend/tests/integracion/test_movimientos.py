from datetime import date, timedelta
from decimal import Decimal

import pytest
import simplejson

from tests.integracion.datos import (
    HOTEL,
    LUIS,
    MARIANA,
    ajustar_como_banco,
    enviar,
    solicitud,
)

RUTA = "/api/movimientos"
OCULTA = "9990000001"


def folio(n: int) -> str:
    return f"RES-2026-{n:06d}"


async def listar(cliente, **parametros):
    respuesta = await cliente.get(RUTA, params=parametros)
    assert respuesta.status_code == 200, respuesta.text
    return simplejson.loads(respuesta.text, use_decimal=True)


@pytest.fixture
async def cuentas(crear_cuenta):
    await crear_cuenta(MARIANA, saldo="20000.00")
    await crear_cuenta(LUIS, saldo="3000.00", titular="Luis Fernando Arce Molina")
    await crear_cuenta(
        HOTEL, saldo="0.00", titular="Hotel Resort Sierra Madre", tipo_cliente="COMERCIAL"
    )


async def test_libro_vacio(cliente):
    respuesta = await cliente.get(RUTA)

    assert respuesta.status_code == 200
    assert respuesta.headers["Cache-Control"] == "no-store"
    assert respuesta.json() == {"total": 0, "limite": 100, "desplazamiento": 0, "movimientos": []}


async def test_una_transferencia_da_un_cargo_y_un_abono_con_su_contraparte(cliente, cuentas):
    await enviar(cliente, solicitud(importe=Decimal("1500.00")))

    cuerpo = await listar(cliente)

    assert cuerpo["total"] == 2
    cargo, abono = cuerpo["movimientos"]
    assert cargo == {
        "folio_operacion": cargo["folio_operacion"],
        "fecha_hora": cargo["fecha_hora"],
        "numero_cuenta": MARIANA,
        "titular": "Mariana Salcido Ruiz",
        "tipo_movimiento": "RETIRO",
        "tipo_operacion": "TRANSFERENCIA",
        "importe": Decimal("1500.00"),
        "saldo_resultante": Decimal("18500.00"),
        "contraparte": HOTEL,
        "sistema_solicitante": "RES",
        "concepto": "Pago reservación SMR-2026-00142",
    }
    assert (abono["numero_cuenta"], abono["titular"]) == (HOTEL, "Hotel Resort Sierra Madre")
    assert (abono["tipo_movimiento"], abono["contraparte"]) == ("DEPOSITO", MARIANA)
    assert abono["saldo_resultante"] == Decimal("1500.00")
    assert cargo["fecha_hora"].endswith("-07:00")


async def test_ordena_del_mas_reciente_al_mas_antiguo(cliente, cuentas):
    for n in range(1, 4):
        await enviar(cliente, solicitud(folio_solicitud=folio(n), importe=Decimal("10.00")))

    cuerpo = await listar(cliente, tipo_movimiento="RETIRO")

    folios = [m["folio_operacion"] for m in cuerpo["movimientos"]]
    assert folios == sorted(folios, reverse=True)


async def test_filtra_por_cuenta_tipos_sistema_y_texto(cliente, cuentas):
    await enviar(cliente, solicitud(folio_solicitud=folio(1)))
    await ajustar_como_banco(cliente, LUIS, "DEPOSITO", "500.00")
    await ajustar_como_banco(cliente, LUIS, "RETIRO", "100.00")

    por_cuenta = await listar(cliente, numero_cuenta=LUIS)
    retiros = await listar(cliente, tipo_movimiento="RETIRO")
    transferencias = await listar(cliente, tipo_operacion="TRANSFERENCIA")
    del_banco = await listar(cliente, sistema_solicitante="BCO")
    por_titular = await listar(cliente, q="arce molina")
    por_concepto = await listar(cliente, q="SMR-2026")
    por_folio = await listar(cliente, q=del_banco["movimientos"][0]["folio_operacion"])

    assert {m["numero_cuenta"] for m in por_cuenta["movimientos"]} == {LUIS}
    assert por_cuenta["total"] == 2
    assert [m["numero_cuenta"] for m in retiros["movimientos"]] == [LUIS, MARIANA]
    assert transferencias["total"] == 2
    assert {m["sistema_solicitante"] for m in del_banco["movimientos"]} == {"BCO"}
    assert del_banco["total"] == 2
    assert por_titular["total"] == 2
    assert por_concepto["total"] == 2
    assert por_folio["total"] == 1


async def test_q_escapa_comodines(cliente, cuentas):
    await enviar(cliente, solicitud(concepto="Pago 100% anticipado"))
    await enviar(cliente, solicitud(folio_solicitud=folio(2), concepto="Pago sin anticipo"))

    cuerpo = await listar(cliente, q="100%")

    assert {m["concepto"] for m in cuerpo["movimientos"]} == {"Pago 100% anticipado"}


async def test_filtra_por_rango_de_fechas(cliente, cuentas):
    await enviar(cliente, solicitud())
    dia = date.fromisoformat((await listar(cliente))["movimientos"][0]["fecha_hora"][:10])

    assert (await listar(cliente, desde=dia.isoformat(), hasta=dia.isoformat()))["total"] == 2
    assert (await listar(cliente, desde=(dia + timedelta(days=1)).isoformat()))["total"] == 0
    assert (await listar(cliente, hasta=(dia - timedelta(days=1)).isoformat()))["total"] == 0


async def test_pagina_con_limite_y_desplazamiento(cliente, cuentas):
    for n in range(1, 4):
        await enviar(cliente, solicitud(folio_solicitud=folio(n), importe=Decimal("10.00")))
    completo = await listar(cliente)

    pagina = await listar(cliente, limite=2, desplazamiento=2)

    assert (pagina["total"], pagina["limite"], pagina["desplazamiento"]) == (6, 2, 2)
    assert pagina["movimientos"] == completo["movimientos"][2:4]


async def test_no_lista_movimientos_de_cuentas_ocultas(cliente, cuentas, crear_cuenta):
    await crear_cuenta(OCULTA, saldo="1000.00", titular="Cuenta oculta", visible_en_consultas=False)
    await enviar(
        cliente,
        solicitud(cuenta_origen=OCULTA, titular_origen="Cuenta oculta", importe=Decimal("10.00")),
    )

    cuerpo = await listar(cliente)

    assert [m["numero_cuenta"] for m in cuerpo["movimientos"]] == [HOTEL]


async def test_nunca_expone_rfc_ni_correo(cliente, cuentas):
    await enviar(cliente, solicitud())

    respuesta = await cliente.get(RUTA)

    assert "rfc" not in respuesta.text
    assert "correo" not in respuesta.text
    assert "@example.com" not in respuesta.text


@pytest.mark.parametrize(
    "parametros",
    [
        {"limite": 0},
        {"limite": 501},
        {"desplazamiento": -1},
        {"numero_cuenta": "123"},
        {"tipo_movimiento": "CARGO"},
        {"tipo_operacion": "PAGO"},
        {"sistema_solicitante": "XXX"},
        {"q": "x" * 121},
        {"q": "a\x00b"},
        {"desde": "2026-12-02", "hasta": "2026-12-01"},
        {"desde": "no-es-fecha"},
    ],
)
async def test_parametros_invalidos_responden_422(cliente, parametros):
    respuesta = await cliente.get(RUTA, params=parametros)

    assert respuesta.status_code == 422


async def test_responde_503_si_falla_la_base(cliente_sin_bd):
    respuesta = await cliente_sin_bd.get(RUTA)

    assert respuesta.status_code == 503
    assert respuesta.json()["error"] == "SERVICIO_NO_DISPONIBLE"


async def test_el_openapi_publica_listar_movimientos(app):
    operacion = app.openapi()["paths"][RUTA]["get"]

    assert operacion["operationId"] == "listarMovimientos"
    assert {"200", "422", "503"} <= set(operacion["responses"])
