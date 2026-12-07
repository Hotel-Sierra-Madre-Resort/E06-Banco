from datetime import datetime
from decimal import Decimal

import pytest
import simplejson
from sqlalchemy import insert

from app.dominio import CodigoRechazo, SistemaSolicitante, TipoOperacion
from app.modelos import Base
from tests.integracion.datos import HOTEL, MARIANA, URL, ajustar_como_banco

TABLA_TRANSACCION = Base.metadata.tables["transaccion"]
RUTA_RESUMEN = "/api/resumen"


async def sembrar_transacciones(motor, filas: list[dict[str, object]]) -> None:
    async with motor.begin() as conexion:
        await conexion.execute(insert(TABLA_TRANSACCION).values(filas))


def fila_transaccion(
    folio_operacion: str,
    fecha_hora: datetime,
    *,
    folio_solicitud: str | None = None,
    sistema: str | None = "RES",
    tipo: str = "TRANSFERENCIA",
    origen: str | None = MARIANA,
    destino: str | None = HOTEL,
    importe: Decimal | None = Decimal("100.00"),
    concepto: str | None = "Pago",
    estatus: str = "APROBADA",
    codigo_rechazo: str | None = None,
) -> dict[str, object]:
    return {
        "folio_operacion": folio_operacion,
        "folio_solicitud": folio_solicitud,
        "sistema_solicitante": sistema,
        "tipo_operacion": tipo,
        "cuenta_origen": origen,
        "cuenta_destino": destino,
        "importe": importe,
        "concepto": concepto,
        "estatus": estatus,
        "codigo_rechazo": codigo_rechazo,
        "fecha_hora": fecha_hora,
        "fecha_hora_solicitud": fecha_hora,
    }


async def test_resumen_vacio_devuelve_ocho_sistemas_seis_codigos_y_tres_tipos(cliente):
    respuesta = await cliente.get(RUTA_RESUMEN)

    assert respuesta.status_code == 200
    assert respuesta.headers["cache-control"] == "no-store"

    cuerpo = simplejson.loads(respuesta.text, parse_float=Decimal)
    assert cuerpo["desde"] is None
    assert cuerpo["hasta"] is None
    assert cuerpo["totales"] == {
        "total": 0,
        "aprobadas": 0,
        "rechazadas": 0,
        "importe_aprobado": Decimal("0.00"),
        "ultima_actividad": None,
    }
    assert [fila["sistema_solicitante"] for fila in cuerpo["por_sistema"]] == list(
        SistemaSolicitante
    )
    assert all(
        fila["total"] == 0
        and fila["aprobadas"] == 0
        and fila["rechazadas"] == 0
        and fila["importe_aprobado"] == Decimal("0.00")
        and fila["codigo_rechazo_frecuente"] is None
        and fila["ultima_actividad"] is None
        for fila in cuerpo["por_sistema"]
    )
    assert [fila["codigo_rechazo"] for fila in cuerpo["por_codigo"]] == list(CodigoRechazo)
    assert all(fila["total"] == 0 and fila["motivo"] for fila in cuerpo["por_codigo"])
    assert [fila["tipo_operacion"] for fila in cuerpo["por_tipo"]] == [
        TipoOperacion.TRANSFERENCIA,
        TipoOperacion.DEPOSITO,
        TipoOperacion.RETIRO,
    ]
    assert all(fila["total"] == 0 and fila["aprobadas"] == 0 for fila in cuerpo["por_tipo"])
    assert cuerpo["por_dia"] == []


async def test_resumen_calcula_agregados_desempate_y_cuadra_con_listado(motor, cliente):
    await sembrar_transacciones(
        motor,
        [
            fila_transaccion(
                "OP-2026-000001",
                datetime(2026, 11, 25, 10, 0, 0),
                folio_solicitud="RES-2026-000001",
                sistema="RES",
                tipo="TRANSFERENCIA",
                importe=Decimal("100.50"),
            ),
            fila_transaccion(
                "OP-2026-000002",
                datetime(2026, 11, 25, 11, 0, 0),
                folio_solicitud="RES-2026-000002",
                sistema="RES",
                tipo="TRANSFERENCIA",
                importe=Decimal("500.00"),
                estatus="RECHAZADA",
                codigo_rechazo="R04",
            ),
            fila_transaccion(
                "OP-2026-000003",
                datetime(2026, 11, 25, 12, 0, 0),
                folio_solicitud="RES-2026-000003",
                sistema="RES",
                tipo="TRANSFERENCIA",
                importe=Decimal("500.00"),
                estatus="RECHAZADA",
                codigo_rechazo="R04",
            ),
            fila_transaccion(
                "OP-2026-000004",
                datetime(2026, 11, 26, 8, 30, 0),
                folio_solicitud="RES-2026-000004",
                sistema="RES",
                tipo="DEPOSITO",
                destino=MARIANA,
                importe=Decimal("200.00"),
                estatus="RECHAZADA",
                codigo_rechazo="R01",
            ),
            fila_transaccion(
                "OP-2026-000005",
                datetime(2026, 11, 26, 9, 30, 0),
                folio_solicitud="RES-2026-000005",
                sistema="RES",
                tipo="RETIRO",
                destino=None,
                importe=Decimal("300.00"),
                estatus="RECHAZADA",
                codigo_rechazo="R01",
            ),
            fila_transaccion(
                "OP-2026-000006",
                datetime(2026, 11, 27, 15, 45, 30),
                folio_solicitud="GEE-2026-000001",
                sistema="GEE",
                tipo="DEPOSITO",
                destino=MARIANA,
                importe=Decimal("250.25"),
            ),
            fila_transaccion(
                "OP-2026-000007",
                datetime(2026, 11, 27, 16, 0, 0),
                folio_solicitud=None,
                sistema=None,
                tipo="RETIRO",
                origen=None,
                destino=None,
                importe=None,
                estatus="RECHAZADA",
                codigo_rechazo="R06",
            ),
        ],
    )

    respuesta = await cliente.get(RUTA_RESUMEN)
    assert respuesta.status_code == 200
    cuerpo = simplejson.loads(respuesta.text, parse_float=Decimal)

    listado = (await cliente.get(URL, params={"limite": 100})).json()
    assert cuerpo["totales"]["total"] == listado["total"] == 7
    assert cuerpo["totales"] == {
        "total": 7,
        "aprobadas": 2,
        "rechazadas": 5,
        "importe_aprobado": Decimal("350.75"),
        "ultima_actividad": "2026-11-27T16:00:00-07:00",
    }

    sistemas = [fila["sistema_solicitante"] for fila in cuerpo["por_sistema"]]
    assert sistemas == [*list(SistemaSolicitante), None]
    por_sistema = {fila["sistema_solicitante"]: fila for fila in cuerpo["por_sistema"]}

    # RES empata 2 R04 y 2 R01 -> gana el código menor (R01).
    assert por_sistema["RES"] == {
        "sistema_solicitante": "RES",
        "total": 5,
        "aprobadas": 1,
        "rechazadas": 4,
        "importe_aprobado": Decimal("100.50"),
        "codigo_rechazo_frecuente": "R01",
        "ultima_actividad": "2026-11-26T09:30:00-07:00",
    }
    assert por_sistema["GEE"]["codigo_rechazo_frecuente"] is None
    assert por_sistema["GEE"]["importe_aprobado"] == Decimal("250.25")
    assert por_sistema[None] == {
        "sistema_solicitante": None,
        "total": 1,
        "aprobadas": 0,
        "rechazadas": 1,
        "importe_aprobado": Decimal("0.00"),
        "codigo_rechazo_frecuente": "R06",
        "ultima_actividad": "2026-11-27T16:00:00-07:00",
    }

    por_codigo = {fila["codigo_rechazo"]: fila["total"] for fila in cuerpo["por_codigo"]}
    assert por_codigo == {"R01": 2, "R02": 0, "R03": 0, "R04": 2, "R05": 0, "R06": 1}

    assert cuerpo["por_tipo"] == [
        {"tipo_operacion": "TRANSFERENCIA", "total": 3, "aprobadas": 1},
        {"tipo_operacion": "DEPOSITO", "total": 2, "aprobadas": 1},
        {"tipo_operacion": "RETIRO", "total": 2, "aprobadas": 0},
    ]

    assert cuerpo["por_dia"] == [
        {"fecha": "2026-11-25", "aprobadas": 1, "rechazadas": 2},
        {"fecha": "2026-11-26", "aprobadas": 0, "rechazadas": 2},
        {"fecha": "2026-11-27", "aprobadas": 1, "rechazadas": 1},
    ]


@pytest.mark.parametrize(
    ("params", "total_esperado", "aprobadas_esperadas", "importe_esperado"),
    [
        ({"desde": "2026-11-26", "hasta": "2026-11-26"}, 1, 1, Decimal("200.00")),
        ({"desde": "2026-11-26"}, 2, 1, Decimal("200.00")),
        ({"hasta": "2026-11-26"}, 2, 1, Decimal("200.00")),
    ],
)
async def test_resumen_filtra_por_rango_de_fechas_en_hermosillo(
    motor, cliente, params, total_esperado, aprobadas_esperadas, importe_esperado
):
    await sembrar_transacciones(
        motor,
        [
            fila_transaccion(
                "OP-2026-000001",
                datetime(2026, 11, 25, 23, 59, 59),
                folio_solicitud="RES-2026-000001",
                importe=Decimal("100.00"),
                estatus="RECHAZADA",
                codigo_rechazo="R03",
            ),
            fila_transaccion(
                "OP-2026-000002",
                datetime(2026, 11, 26, 0, 0, 0),
                folio_solicitud="RES-2026-000002",
                importe=Decimal("200.00"),
            ),
            fila_transaccion(
                "OP-2026-000003",
                datetime(2026, 11, 27, 0, 0, 0),
                folio_solicitud="RES-2026-000003",
                importe=Decimal("300.00"),
                estatus="RECHAZADA",
                codigo_rechazo="R01",
            ),
        ],
    )

    respuesta = await cliente.get(RUTA_RESUMEN, params=params)
    assert respuesta.status_code == 200
    cuerpo = simplejson.loads(respuesta.text, parse_float=Decimal)
    assert cuerpo["desde"] == params.get("desde")
    assert cuerpo["hasta"] == params.get("hasta")
    assert cuerpo["totales"]["total"] == total_esperado
    assert cuerpo["totales"]["aprobadas"] == aprobadas_esperadas
    assert cuerpo["totales"]["importe_aprobado"] == importe_esperado


async def test_resumen_rechaza_desde_posterior_a_hasta_con_422(cliente):
    respuesta = await cliente.get(
        RUTA_RESUMEN, params={"desde": "2026-11-27", "hasta": "2026-11-26"}
    )

    assert respuesta.status_code == 422


async def test_resumen_responde_503_si_falla_la_base(cliente_sin_bd):
    respuesta = await cliente_sin_bd.get(RUTA_RESUMEN)

    assert respuesta.status_code == 503
    assert respuesta.headers["cache-control"] == "no-store"
    assert respuesta.json()["error"] == "SERVICIO_NO_DISPONIBLE"


async def test_la_fila_del_banco_solo_aparece_si_hubo_ajustes(cliente, crear_cuenta):
    await crear_cuenta(MARIANA, saldo="1000.00")
    sin_ajustes = (await cliente.get(RUTA_RESUMEN)).json()
    await ajustar_como_banco(cliente, MARIANA, "DEPOSITO", "250.00")
    await ajustar_como_banco(cliente, MARIANA, "RETIRO", "5000.00")

    cuerpo = simplejson.loads((await cliente.get(RUTA_RESUMEN)).text, use_decimal=True)

    assert [f["sistema_solicitante"] for f in sin_ajustes["por_sistema"]] == list(
        SistemaSolicitante
    )
    assert [f["sistema_solicitante"] for f in cuerpo["por_sistema"]] == [
        *SistemaSolicitante,
        "BCO",
    ]
    banco = cuerpo["por_sistema"][-1]
    assert (banco["total"], banco["aprobadas"], banco["rechazadas"]) == (2, 1, 1)
    assert banco["importe_aprobado"] == Decimal("250.00")
    assert banco["codigo_rechazo_frecuente"] == "R03"
    assert cuerpo["totales"]["total"] == 2


async def test_la_fila_del_banco_va_antes_de_la_fila_sin_sistema(motor, cliente, crear_cuenta):
    await crear_cuenta(MARIANA, saldo="1000.00")
    await ajustar_como_banco(cliente, MARIANA, "DEPOSITO", "250.00")
    await sembrar_transacciones(
        motor,
        [
            fila_transaccion(
                "OP-2026-900001",
                datetime(2026, 11, 20, 10, 0, 0),
                sistema=None,
                estatus="RECHAZADA",
                codigo_rechazo="R06",
            )
        ],
    )

    cuerpo = (await cliente.get(RUTA_RESUMEN)).json()

    assert [f["sistema_solicitante"] for f in cuerpo["por_sistema"]][-2:] == ["BCO", None]
