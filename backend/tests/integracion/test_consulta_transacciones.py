from datetime import datetime
from decimal import Decimal

import pytest
import simplejson
from sqlalchemy import insert

from app.modelos import Base
from tests.integracion.datos import HOTEL, MARIANA, URL, ajustar_como_banco, enviar, solicitud

TABLA_TRANSACCION = Base.metadata.tables["transaccion"]
TABLA_MOVIMIENTO = Base.metadata.tables["movimiento"]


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
    origen: str | None = "3514126802",
    destino: str | None = "8103021410",
    importe: Decimal | None = Decimal("100.00"),
    concepto: str | None = "Pago",
    estatus: str = "APROBADA",
    codigo_rechazo: str | None = None,
    fecha_hora_solicitud: datetime | None = None,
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
        "fecha_hora_solicitud": fecha_hora_solicitud or fecha_hora,
    }


async def test_listado_vacio(cliente):
    respuesta = await cliente.get(URL)

    assert respuesta.status_code == 200
    assert respuesta.json() == {
        "total": 0,
        "limite": 100,
        "desplazamiento": 0,
        "transacciones": [],
    }


async def test_ordena_descendente_por_fecha_hora_y_folio_operacion(cliente, motor):
    misma_hora = datetime(2026, 11, 20, 10, 0, 0)
    await sembrar_transacciones(
        motor,
        [
            fila_transaccion("OP-2026-000001", datetime(2026, 11, 19, 9, 0, 0)),
            fila_transaccion("OP-2026-000002", misma_hora),
            fila_transaccion("OP-2026-000003", misma_hora),
        ],
    )

    respuesta = await cliente.get(URL)

    folios = [item["folio_operacion"] for item in respuesta.json()["transacciones"]]
    assert folios == ["OP-2026-000003", "OP-2026-000002", "OP-2026-000001"]


async def test_filtra_por_q_en_los_cinco_campos_y_escapa_comodines(cliente, motor):
    await sembrar_transacciones(
        motor,
        [
            fila_transaccion(
                "OP-2026-000001",
                datetime(2026, 11, 20, 9, 0, 0),
                folio_solicitud="SPA-2026-000010",
                origen="1111222233",
                destino="4444555566",
                concepto="Descuento 50% en spa_vip",
            ),
            fila_transaccion(
                "OP-2026-000002",
                datetime(2026, 11, 20, 10, 0, 0),
                folio_solicitud="RES-2026-000020",
                origen="7777888899",
                destino="0000111122",
                concepto="Reserva normal",
            ),
            fila_transaccion(
                "OP-2026-000003",
                datetime(2026, 11, 20, 11, 0, 0),
                folio_solicitud="RES-2026-000030",
                origen="9999000011",
                destino="2222333344",
                concepto="Descuento 500 en spaXvip",
            ),
        ],
    )

    for consulta, esperado in [
        ("000001", ["OP-2026-000001"]),
        ("SPA-2026", ["OP-2026-000001"]),
        ("11112222", ["OP-2026-000001"]),
        ("44445555", ["OP-2026-000001"]),
        ("%", ["OP-2026-000001"]),
        ("spa_vip", ["OP-2026-000001"]),
        ("50% en spa_vip", ["OP-2026-000001"]),
        ("   ", ["OP-2026-000003", "OP-2026-000002", "OP-2026-000001"]),
    ]:
        respuesta = await cliente.get(URL, params={"q": consulta})
        folios = [item["folio_operacion"] for item in respuesta.json()["transacciones"]]
        assert folios == esperado


async def test_filtra_por_estatus_tipo_sistema_y_combinados(cliente, motor):
    await sembrar_transacciones(
        motor,
        [
            fila_transaccion(
                "OP-2026-000001",
                datetime(2026, 11, 20, 9, 0, 0),
                sistema="RES",
                tipo="TRANSFERENCIA",
                estatus="APROBADA",
            ),
            fila_transaccion(
                "OP-2026-000002",
                datetime(2026, 11, 20, 10, 0, 0),
                sistema="SPA",
                tipo="RETIRO",
                destino=None,
                estatus="RECHAZADA",
                codigo_rechazo="R03",
            ),
            fila_transaccion(
                "OP-2026-000003",
                datetime(2026, 11, 20, 11, 0, 0),
                sistema="SPA",
                tipo="DEPOSITO",
                destino="3514126802",
                estatus="RECHAZADA",
                codigo_rechazo="R01",
            ),
        ],
    )

    r_estatus = await cliente.get(URL, params={"estatus": "RECHAZADA"})
    r_tipo = await cliente.get(URL, params={"tipo_operacion": "DEPOSITO"})
    r_sistema = await cliente.get(URL, params={"sistema_solicitante": "SPA"})
    r_combinado = await cliente.get(
        URL,
        params={
            "estatus": "RECHAZADA",
            "tipo_operacion": "RETIRO",
            "sistema_solicitante": "SPA",
        },
    )

    assert [x["folio_operacion"] for x in r_estatus.json()["transacciones"]] == [
        "OP-2026-000003",
        "OP-2026-000002",
    ]
    assert [x["folio_operacion"] for x in r_tipo.json()["transacciones"]] == ["OP-2026-000003"]
    assert [x["folio_operacion"] for x in r_sistema.json()["transacciones"]] == [
        "OP-2026-000003",
        "OP-2026-000002",
    ]
    assert r_combinado.json()["total"] == 1
    assert [x["folio_operacion"] for x in r_combinado.json()["transacciones"]] == ["OP-2026-000002"]


async def test_filtra_por_codigo_rechazo_y_combinado(cliente, motor):
    await sembrar_transacciones(
        motor,
        [
            fila_transaccion(
                "OP-2026-000001",
                datetime(2026, 11, 20, 9, 0, 0),
                sistema="RES",
                estatus="APROBADA",
            ),
            fila_transaccion(
                "OP-2026-000002",
                datetime(2026, 11, 20, 10, 0, 0),
                sistema="SPA",
                estatus="RECHAZADA",
                codigo_rechazo="R03",
            ),
            fila_transaccion(
                "OP-2026-000003",
                datetime(2026, 11, 20, 11, 0, 0),
                sistema="RES",
                estatus="RECHAZADA",
                codigo_rechazo="R03",
            ),
            fila_transaccion(
                "OP-2026-000004",
                datetime(2026, 11, 20, 12, 0, 0),
                sistema="SPA",
                estatus="RECHAZADA",
                codigo_rechazo="R01",
            ),
        ],
    )

    solo_r03 = await cliente.get(URL, params={"codigo_rechazo": "R03"})
    combinado = await cliente.get(
        URL, params={"codigo_rechazo": "R03", "sistema_solicitante": "SPA", "estatus": "RECHAZADA"}
    )

    assert [x["folio_operacion"] for x in solo_r03.json()["transacciones"]] == [
        "OP-2026-000003",
        "OP-2026-000002",
    ]
    assert [x["folio_operacion"] for x in combinado.json()["transacciones"]] == ["OP-2026-000002"]

    aprobada_con_codigo = await cliente.get(
        URL, params={"estatus": "APROBADA", "codigo_rechazo": "R03"}
    )
    assert aprobada_con_codigo.status_code == 200
    assert aprobada_con_codigo.json()["total"] == 0


async def test_filtra_por_rango_de_fechas_en_bordes_del_dia(cliente, motor):
    await sembrar_transacciones(
        motor,
        [
            fila_transaccion("OP-2026-000001", datetime(2026, 11, 19, 23, 59, 59)),
            fila_transaccion("OP-2026-000002", datetime(2026, 11, 20, 0, 0, 0)),
            fila_transaccion("OP-2026-000003", datetime(2026, 11, 21, 23, 59, 59)),
            fila_transaccion("OP-2026-000004", datetime(2026, 11, 22, 0, 0, 0)),
        ],
    )

    desde_solo = await cliente.get(URL, params={"desde": "2026-11-20"})
    hasta_solo = await cliente.get(URL, params={"hasta": "2026-11-21"})
    rango = await cliente.get(URL, params={"desde": "2026-11-20", "hasta": "2026-11-21"})

    assert [x["folio_operacion"] for x in desde_solo.json()["transacciones"]] == [
        "OP-2026-000004",
        "OP-2026-000003",
        "OP-2026-000002",
    ]
    assert [x["folio_operacion"] for x in hasta_solo.json()["transacciones"]] == [
        "OP-2026-000003",
        "OP-2026-000002",
        "OP-2026-000001",
    ]
    assert [x["folio_operacion"] for x in rango.json()["transacciones"]] == [
        "OP-2026-000003",
        "OP-2026-000002",
    ]

    limite_max = await cliente.get(URL, params={"hasta": "9999-12-31"})
    assert limite_max.status_code == 200
    assert limite_max.json()["total"] == 4


async def test_rango_de_un_solo_dia_incluye_hasta_el_ultimo_microsegundo(cliente, motor):
    await sembrar_transacciones(
        motor,
        [
            fila_transaccion("OP-2026-000001", datetime(2026, 11, 19, 23, 59, 59, 999999)),
            fila_transaccion("OP-2026-000002", datetime(2026, 11, 20, 0, 0, 0)),
            fila_transaccion("OP-2026-000003", datetime(2026, 11, 20, 23, 59, 59, 999999)),
            fila_transaccion("OP-2026-000004", datetime(2026, 11, 21, 0, 0, 0)),
        ],
    )

    respuesta = await cliente.get(URL, params={"desde": "2026-11-20", "hasta": "2026-11-20"})

    assert [x["folio_operacion"] for x in respuesta.json()["transacciones"]] == [
        "OP-2026-000003",
        "OP-2026-000002",
    ]


async def test_rango_invertido_indica_el_parametro_desde(cliente):
    respuesta = await cliente.get(URL, params={"desde": "2026-11-25", "hasta": "2026-11-20"})

    assert respuesta.status_code == 422
    [detalle] = respuesta.json()["detail"]
    assert detalle["loc"] == ["query", "desde"]
    assert "posterior" in detalle["msg"]


async def test_lecturas_no_se_guardan_en_cache(cliente, cuentas_del_pr8):
    aprobada = await enviar(cliente, solicitud())

    listado = await cliente.get(URL)
    detalle = await cliente.get(f"{URL}/{aprobada.json()['folio_operacion']}")
    inexistente = await cliente.get(f"{URL}/OP-2026-999999")

    for respuesta in (listado, detalle, inexistente):
        assert respuesta.headers["cache-control"] == "no-store"


async def test_paginacion_y_total_consistente(cliente, motor):
    filas = [
        fila_transaccion(f"OP-2026-00000{i}", datetime(2026, 11, 20, 10, i, 0)) for i in range(1, 6)
    ]
    await sembrar_transacciones(motor, filas)

    pagina = await cliente.get(URL, params={"limite": 2, "desplazamiento": 2})

    cuerpo = pagina.json()
    assert cuerpo["total"] == 5
    assert cuerpo["limite"] == 2
    assert cuerpo["desplazamiento"] == 2
    assert [x["folio_operacion"] for x in cuerpo["transacciones"]] == [
        "OP-2026-000003",
        "OP-2026-000002",
    ]


@pytest.mark.parametrize(
    "params",
    [
        {"limite": 0},
        {"limite": 501},
        {"desplazamiento": -1},
        {"desplazamiento": 1_000_001},
        {"q": "a" * 121},
        {"q": "abc\x00def"},
        {"estatus": "PENDIENTE"},
        {"tipo_operacion": "PAGO"},
        {"sistema_solicitante": "XXX"},
        {"codigo_rechazo": "R99"},
        {"desde": "no-es-fecha"},
        {"hasta": "2026-13-40"},
        {"desde": "2026-11-25", "hasta": "2026-11-20"},
    ],
)
async def test_parametros_invalidos_responden_422(cliente, params):
    respuesta = await cliente.get(URL, params=params)

    assert respuesta.status_code == 422


async def test_listado_con_bd_caida_responde_503(cliente_sin_bd):
    respuesta = await cliente_sin_bd.get(URL)

    assert respuesta.status_code == 503
    assert respuesta.headers["cache-control"] == "no-store"
    assert respuesta.json()["error"] == "SERVICIO_NO_DISPONIBLE"


# --- Detalle por folio_operacion ---


async def test_detalle_transferencia_aprobada_incluye_titular_y_movimientos_ordenados(
    cliente, cuentas_del_pr8
):
    creada = (await enviar(cliente, solicitud())).json()

    respuesta = await cliente.get(f"{URL}/{creada['folio_operacion']}")

    assert respuesta.status_code == 200
    datos_decimal = simplejson.loads(respuesta.text, parse_float=Decimal)
    assert datos_decimal["titular_origen"] == "Mariana Salcido Ruiz"
    assert datos_decimal["motivo_rechazo"] is None
    assert datos_decimal["fecha_hora_solicitud"] == "2026-11-15T09:04:12-07:00"
    assert datos_decimal["importe"] == Decimal("16650.00")
    assert [m["tipo_movimiento"] for m in datos_decimal["movimientos"]] == ["RETIRO", "DEPOSITO"]
    assert datos_decimal["movimientos"][0] == {
        "tipo_movimiento": "RETIRO",
        "numero_cuenta": MARIANA,
        "importe": Decimal("16650.00"),
        "saldo_resultante": Decimal("3350.00"),
    }
    assert datos_decimal["movimientos"][1] == {
        "tipo_movimiento": "DEPOSITO",
        "numero_cuenta": HOTEL,
        "importe": Decimal("16650.00"),
        "saldo_resultante": Decimal("16650.00"),
    }


async def test_detalle_ordena_retiro_antes_de_deposito_aunque_deposito_se_inserte_primero(
    cliente, motor, cuentas_del_pr8
):
    folio = "OP-2026-000777"
    async with motor.begin() as conexion:
        await conexion.execute(
            insert(TABLA_TRANSACCION).values(
                fila_transaccion(
                    folio,
                    datetime(2026, 11, 21, 12, 0, 0),
                    origen=MARIANA,
                    destino=HOTEL,
                    importe=Decimal("250.00"),
                )
            )
        )
        await conexion.execute(
            insert(TABLA_MOVIMIENTO).values(
                [
                    {
                        "folio_operacion": folio,
                        "tipo_movimiento": "DEPOSITO",
                        "numero_cuenta": HOTEL,
                        "importe": Decimal("250.00"),
                        "saldo_resultante": Decimal("250.00"),
                    },
                    {
                        "folio_operacion": folio,
                        "tipo_movimiento": "RETIRO",
                        "numero_cuenta": MARIANA,
                        "importe": Decimal("250.00"),
                        "saldo_resultante": Decimal("19750.00"),
                    },
                ]
            )
        )

    respuesta = await cliente.get(f"{URL}/{folio}")

    assert respuesta.status_code == 200
    assert [m["tipo_movimiento"] for m in respuesta.json()["movimientos"]] == ["RETIRO", "DEPOSITO"]


@pytest.mark.parametrize(
    ("cambios", "tipo_movimiento_esperado"),
    [
        ({"cuenta_destino": MARIANA, "importe": Decimal("500.00")}, "DEPOSITO"),
        ({"cuenta_destino": None, "importe": Decimal("500.00")}, "RETIRO"),
    ],
)
async def test_detalle_deposito_y_retiro_aprobados(
    cliente, cuentas_del_pr8, cambios, tipo_movimiento_esperado
):
    creada = (await enviar(cliente, solicitud(**cambios))).json()

    respuesta = await cliente.get(f"{URL}/{creada['folio_operacion']}")

    assert respuesta.status_code == 200
    cuerpo = respuesta.json()
    assert len(cuerpo["movimientos"]) == 1
    assert cuerpo["movimientos"][0]["tipo_movimiento"] == tipo_movimiento_esperado


async def test_detalle_r01_cuenta_inexistente_tiene_titular_nulo_y_motivo(cliente, cuentas_del_pr8):
    creada = (await enviar(cliente, solicitud(cuenta_origen="9999999999"))).json()

    respuesta = await cliente.get(f"{URL}/{creada['folio_operacion']}")

    assert respuesta.status_code == 200
    cuerpo = respuesta.json()
    assert cuerpo["codigo_rechazo"] == "R01"
    assert cuerpo["titular_origen"] is None
    assert cuerpo["motivo_rechazo"]
    assert cuerpo["movimientos"] == []


async def test_detalle_r04_con_cuenta_existente_muestra_titular_registrado_y_motivo(
    cliente, cuentas_del_pr8
):
    creada = (await enviar(cliente, solicitud(titular_origen="Otro Titular"))).json()

    respuesta = await cliente.get(f"{URL}/{creada['folio_operacion']}")

    assert respuesta.status_code == 200
    cuerpo = respuesta.json()
    assert cuerpo["codigo_rechazo"] == "R04"
    assert cuerpo["titular_origen"] == "Mariana Salcido Ruiz"
    assert cuerpo["motivo_rechazo"]
    assert cuerpo["movimientos"] == []


@pytest.mark.parametrize(
    "folio", ["OP-2026-999999", "no-es-folio", "folio-demasiado-largo-para-char14"]
)
async def test_detalle_folio_inexistente_responde_404(cliente, folio):
    respuesta = await cliente.get(f"{URL}/{folio}")

    assert respuesta.status_code == 404
    assert respuesta.json()["error"] == "TRANSACCION_NO_ENCONTRADA"


async def test_consulta_y_detalle_de_r06_con_campos_nulos(cliente):
    creada = (await enviar(cliente, {})).json()
    folio = creada["folio_operacion"]

    listado = await cliente.get(URL)
    detalle = await cliente.get(f"{URL}/{folio}")

    assert listado.status_code == 200
    assert listado.json()["total"] == 1
    item = listado.json()["transacciones"][0]
    for campo in (
        "folio_solicitud",
        "sistema_solicitante",
        "cuenta_origen",
        "cuenta_destino",
        "importe",
        "concepto",
    ):
        assert item[campo] is None

    assert detalle.status_code == 200
    cuerpo = detalle.json()
    assert cuerpo["codigo_rechazo"] == "R06"
    assert cuerpo["motivo_rechazo"]
    assert cuerpo["movimientos"] == []
    for campo in (
        "folio_solicitud",
        "sistema_solicitante",
        "cuenta_origen",
        "cuenta_destino",
        "importe",
        "concepto",
        "titular_origen",
        "fecha_hora_solicitud",
    ):
        assert cuerpo[campo] is None


async def test_detalle_con_bd_caida_responde_503(cliente_sin_bd):
    respuesta = await cliente_sin_bd.get(f"{URL}/OP-2026-000001")

    assert respuesta.status_code == 503
    assert respuesta.headers["cache-control"] == "no-store"
    assert respuesta.json()["error"] == "SERVICIO_NO_DISPONIBLE"


async def test_filtra_los_ajustes_del_banco(cliente, crear_cuenta):
    await crear_cuenta(MARIANA, saldo="20000.00")
    await crear_cuenta(HOTEL, saldo="0.00", titular="Hotel", tipo_cliente="COMERCIAL")
    await enviar(cliente, solicitud())
    await ajustar_como_banco(cliente, MARIANA, "DEPOSITO", "500.00")

    respuesta = await cliente.get(URL, params={"sistema_solicitante": "BCO"})

    assert respuesta.status_code == 200
    cuerpo = respuesta.json()
    assert cuerpo["total"] == 1
    ajuste = cuerpo["transacciones"][0]
    assert ajuste["sistema_solicitante"] == "BCO"
    assert ajuste["folio_solicitud"].startswith("BCO-")
