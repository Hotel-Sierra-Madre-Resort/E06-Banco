from datetime import datetime
from decimal import Decimal

import pytest
from sqlalchemy import insert

from app.configuracion import Configuracion
from app.main import crear_app
from app.modelos import Base
from tests.integracion.contrato import cliente_que_valida_el_contrato
from tests.integracion.datos import URL

TABLA_TRANSACCION = Base.metadata.tables["transaccion"]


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
        ],
    )

    for consulta, esperado in [
        ("000001", ["OP-2026-000001"]),
        ("SPA-2026", ["OP-2026-000001"]),
        ("11112222", ["OP-2026-000001"]),
        ("44445555", ["OP-2026-000001"]),
        ("50% en spa_vip", ["OP-2026-000001"]),
        ("   ", ["OP-2026-000002", "OP-2026-000001"]),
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
        {"estatus": "PENDIENTE"},
        {"tipo_operacion": "PAGO"},
        {"sistema_solicitante": "XXX"},
    ],
)
async def test_parametros_invalidos_responden_422(cliente, params):
    respuesta = await cliente.get(URL, params=params)

    assert respuesta.status_code == 422


async def test_listado_con_bd_caida_responde_503():
    sin_bd = Configuracion(
        _env_file=None, url_bd="postgresql+asyncpg://banco:clave@127.0.0.1:1/banco_pruebas"
    )
    app = crear_app(sin_bd)
    try:
        async with cliente_que_valida_el_contrato(app) as cliente_local:
            respuesta = await cliente_local.get(URL)
    finally:
        await app.state.motor.dispose()

    assert respuesta.status_code == 503
    assert respuesta.json()["error"] == "SERVICIO_NO_DISPONIBLE"
