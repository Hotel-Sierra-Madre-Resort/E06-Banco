from decimal import Decimal

import pytest
import simplejson

from app.semilla import CLIENTES_DE_LA_DOCENTE, cargar_semilla
from tests.integracion.datos import HOTEL, MARIANA, enviar, solicitud

RUTA_CUENTAS = "/api/cuentas"


async def test_listado_vacio(cliente):
    respuesta = await cliente.get(RUTA_CUENTAS)

    assert respuesta.status_code == 200
    assert respuesta.headers["cache-control"] == "no-store"
    assert respuesta.json() == {
        "total": 0,
        "limite": 100,
        "desplazamiento": 0,
        "cuentas": [],
    }


async def test_con_semilla_lista_las_22_cuentas_incluidas_las_de_la_docente_y_ordena(
    motor, cliente
):
    await cargar_semilla(motor)

    respuesta = await cliente.get(RUTA_CUENTAS)
    assert respuesta.status_code == 200
    cuerpo = simplejson.loads(respuesta.text, parse_float=Decimal)

    assert cuerpo["total"] == 22
    numeros = [c["numero_cuenta"] for c in cuerpo["cuentas"]]
    assert len(numeros) == 22

    cuentas_docente = {c.numero_cuenta for cli in CLIENTES_DE_LA_DOCENTE for c in cli.cuentas}
    assert cuentas_docente <= set(numeros)

    # Orden: sistema NULLS FIRST, tipo_cliente (COMERCIAL < GENERAL), numero_cuenta.
    claves_orden = [
        (
            0 if c["sistema"] is None else 1,
            c["sistema"] or "",
            c["tipo_cliente"],
            c["numero_cuenta"],
        )
        for c in cuerpo["cuentas"]
    ]
    assert claves_orden == sorted(claves_orden)


async def test_nunca_expone_rfc_ni_correo(motor, cliente):
    await cargar_semilla(motor)

    respuesta = await cliente.get(RUTA_CUENTAS)
    cuerpo = respuesta.json()

    for cuenta in cuerpo["cuentas"]:
        assert "rfc" not in cuenta
        assert "correo" not in cuenta
    assert "@example.com" not in respuesta.text
    assert "FICPR8" not in respuesta.text


async def test_filtra_por_q_escapa_like_y_por_enums(crear_cuenta, cliente):
    await crear_cuenta(
        "1000000001",
        saldo="500.00",
        titular="Ana 100%_real\\test",
        tipo_cliente="GENERAL",
        sistema="RES",
        estatus="ACTIVA",
    )
    await crear_cuenta(
        "1000000002",
        saldo="1500.00",
        titular="Ana 1000xrealXtest",
        tipo_cliente="COMERCIAL",
        sistema="RES",
        estatus="INACTIVA",
    )
    await crear_cuenta(
        "1000000003",
        saldo="2000.00",
        titular="Beto Gómez",
        tipo_cliente="GENERAL",
        sistema="CIO",
        estatus="ACTIVA",
    )

    por_numero = (await cliente.get(RUTA_CUENTAS, params={"q": "000003"})).json()
    assert [c["numero_cuenta"] for c in por_numero["cuentas"]] == ["1000000003"]

    por_titular_like = (await cliente.get(RUTA_CUENTAS, params={"q": "100%_real\\"})).json()
    assert [c["numero_cuenta"] for c in por_titular_like["cuentas"]] == ["1000000001"]

    por_sistema = (await cliente.get(RUTA_CUENTAS, params={"sistema": "RES"})).json()
    assert [c["numero_cuenta"] for c in por_sistema["cuentas"]] == ["1000000002", "1000000001"]

    por_tipo_y_estatus = (
        await cliente.get(
            RUTA_CUENTAS,
            params={"sistema": "RES", "tipo_cliente": "COMERCIAL", "estatus": "INACTIVA"},
        )
    ).json()
    assert [c["numero_cuenta"] for c in por_tipo_y_estatus["cuentas"]] == ["1000000002"]


async def test_pagina_y_devuelve_ultimo_movimiento_en_hermosillo(
    cuentas_del_pr8, crear_cuenta, cliente
):
    await crear_cuenta("9999999991", saldo="10.00", visible_en_consultas=False)

    primera = await enviar(
        cliente,
        solicitud(
            folio_solicitud="RES-2026-000001",
            fecha_hora="2026-11-15T09:04:12-07:00",
            importe=Decimal("100.00"),
        ),
    )
    assert primera.json()["estatus"] == "APROBADA"

    segunda = await enviar(
        cliente,
        solicitud(
            folio_solicitud="RES-2026-000002",
            fecha_hora="2026-11-16T14:20:00-07:00",
            importe=Decimal("50.00"),
        ),
    )
    assert segunda.json()["estatus"] == "APROBADA"

    fecha_segunda = segunda.json()["fecha_hora"]

    pagina = (await cliente.get(RUTA_CUENTAS, params={"limite": 2, "desplazamiento": 1})).json()
    assert pagina["total"] == 3
    assert pagina["limite"] == 2
    assert pagina["desplazamiento"] == 1
    assert len(pagina["cuentas"]) == 2

    todos = {c["numero_cuenta"]: c for c in (await cliente.get(RUTA_CUENTAS)).json()["cuentas"]}
    assert set(todos) == {MARIANA, "7448067658", HOTEL}
    assert todos[MARIANA]["ultimo_movimiento"] == fecha_segunda
    assert todos[HOTEL]["ultimo_movimiento"] == fecha_segunda
    assert todos["7448067658"]["ultimo_movimiento"] is None


@pytest.mark.parametrize(
    "params",
    [
        {"q": "abc\x00def"},
        {"q": "x" * 121},
        {"sistema": "XXX"},
        {"tipo_cliente": "VIP"},
        {"estatus": "CERRADA"},
        {"limite": 0},
        {"limite": 501},
        {"desplazamiento": -1},
    ],
)
async def test_rechaza_parametros_invalidos_con_422(cliente, params):
    respuesta = await cliente.get(RUTA_CUENTAS, params=params)

    assert respuesta.status_code == 422


async def test_cuentas_responde_503_si_falla_la_base(cliente_sin_bd):
    respuesta = await cliente_sin_bd.get(RUTA_CUENTAS)

    assert respuesta.status_code == 503
    assert respuesta.headers["cache-control"] == "no-store"
    assert respuesta.json()["error"] == "SERVICIO_NO_DISPONIBLE"
