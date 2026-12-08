from datetime import datetime
from decimal import Decimal

import pytest
import simplejson
from sqlalchemy import insert

from app.modelos import Base
from app.semilla import CLIENTES_DE_LA_DOCENTE, cargar_semilla
from tests.integracion.datos import HOTEL, LUIS, MARIANA, ajustar_como_banco

TABLA_TRANSACCION = Base.metadata.tables["transaccion"]
TABLA_MOVIMIENTO = Base.metadata.tables["movimiento"]
RUTA_CUENTAS = "/api/cuentas"


async def sembrar_operaciones(
    motor,
    transacciones: list[dict[str, object]],
    movimientos: list[dict[str, object]],
) -> None:
    async with motor.begin() as conexion:
        if transacciones:
            await conexion.execute(insert(TABLA_TRANSACCION).values(transacciones))
        if movimientos:
            await conexion.execute(insert(TABLA_MOVIMIENTO).values(movimientos))


def fila_tx(
    folio_operacion: str,
    fecha_hora: datetime,
    *,
    tipo: str = "TRANSFERENCIA",
    origen: str | None = MARIANA,
    destino: str | None = HOTEL,
    importe: Decimal | None = Decimal("100.00"),
    estatus: str = "APROBADA",
    codigo_rechazo: str | None = None,
    sistema: str | None = "RES",
    concepto: str | None = "Operación",
) -> dict[str, object]:
    return {
        "folio_operacion": folio_operacion,
        "folio_solicitud": None,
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


def fila_mov(
    folio_operacion: str,
    tipo_movimiento: str,
    numero_cuenta: str,
    importe: Decimal,
    saldo_resultante: Decimal,
) -> dict[str, object]:
    return {
        "folio_operacion": folio_operacion,
        "tipo_movimiento": tipo_movimiento,
        "numero_cuenta": numero_cuenta,
        "importe": importe,
        "saldo_resultante": saldo_resultante,
    }


async def test_detalle_cuenta_devuelve_rechazos_sin_rfc_ni_correo(motor, cuentas_del_pr8, cliente):
    await sembrar_operaciones(
        motor,
        [
            fila_tx(
                "OP-2026-000001",
                datetime(2026, 11, 20, 10, 0, 0),
                origen=MARIANA,
                destino=HOTEL,
                estatus="RECHAZADA",
                codigo_rechazo="R03",
            ),
            fila_tx(
                "OP-2026-000002",
                datetime(2026, 11, 21, 10, 0, 0),
                origen=LUIS,
                destino=MARIANA,
                estatus="RECHAZADA",
                codigo_rechazo="R02",
            ),
            fila_tx(
                "OP-2026-000003",
                datetime(2026, 11, 22, 10, 0, 0),
                tipo="DEPOSITO",
                origen=MARIANA,
                destino=MARIANA,
                estatus="RECHAZADA",
                codigo_rechazo="R04",
            ),
            fila_tx(
                "OP-2026-000004",
                datetime(2026, 11, 23, 10, 0, 0),
                tipo="DEPOSITO",
                origen=MARIANA,
                destino=MARIANA,
                estatus="APROBADA",
                importe=Decimal("250.00"),
            ),
        ],
        [fila_mov("OP-2026-000004", "DEPOSITO", MARIANA, Decimal("250.00"), Decimal("20250.00"))],
    )

    respuesta = await cliente.get(f"{RUTA_CUENTAS}/{MARIANA}")
    assert respuesta.status_code == 200
    assert respuesta.headers["cache-control"] == "no-store"

    cuerpo = simplejson.loads(respuesta.text, parse_float=Decimal)
    assert cuerpo == {
        "numero_cuenta": MARIANA,
        "titular": "Mariana Salcido Ruiz",
        "tipo_cliente": "GENERAL",
        "estatus": "ACTIVA",
        "saldo": Decimal("20000.00"),
        "fecha_apertura": "2026-01-01",
        "sistema": None,
        "ultimo_movimiento": "2026-11-23T10:00:00-07:00",
        "transacciones_rechazadas": 3,
    }
    assert "rfc" not in cuerpo
    assert "correo" not in cuerpo


@pytest.mark.parametrize("numero", ["abc", "123", "9999999999"])
async def test_detalle_y_movimientos_devuelven_404_si_no_existe_o_formato_invalido(cliente, numero):
    r_detalle = await cliente.get(f"{RUTA_CUENTAS}/{numero}")
    r_movs = await cliente.get(f"{RUTA_CUENTAS}/{numero}/movimientos")

    for r in (r_detalle, r_movs):
        assert r.status_code == 404
        assert r.headers["cache-control"] == "no-store"
        assert r.json()["error"] == "CUENTA_NO_ENCONTRADA"


async def test_cuentas_de_la_docente_se_consultan_con_su_titular_ficticio(motor, cliente):
    await cargar_semilla(motor)

    for cli in CLIENTES_DE_LA_DOCENTE:
        for cuenta in cli.cuentas:
            r_detalle = await cliente.get(f"{RUTA_CUENTAS}/{cuenta.numero_cuenta}")
            r_movs = await cliente.get(f"{RUTA_CUENTAS}/{cuenta.numero_cuenta}/movimientos")
            assert r_detalle.status_code == 200
            assert r_movs.status_code == 200
            assert r_detalle.json()["titular"] == cli.nombre


async def test_movimientos_cuenta_vacia(cuentas_del_pr8, cliente):
    respuesta = await cliente.get(f"{RUTA_CUENTAS}/{MARIANA}/movimientos")
    assert respuesta.status_code == 200
    assert respuesta.headers["cache-control"] == "no-store"

    cuerpo = simplejson.loads(respuesta.text, parse_float=Decimal)
    assert cuerpo == {
        "numero_cuenta": MARIANA,
        "periodo": {
            "desde": None,
            "hasta": None,
            "saldo_inicial": Decimal("20000.00"),
            "abonos": Decimal("0.00"),
            "cargos": Decimal("0.00"),
            "saldo_final": Decimal("20000.00"),
        },
        "total": 0,
        "limite": 100,
        "desplazamiento": 0,
        "movimientos": [],
    }


async def test_movimientos_calcula_periodo_contraparte_y_paginacion(motor, crear_cuenta, cliente):
    # Saldo inicial real antes de los 4 movimientos = 1000.00; saldo actual tras ellos = 1150.00.
    await crear_cuenta(MARIANA, saldo="1150.00", sistema="RES")
    await crear_cuenta(
        HOTEL, saldo="500.00", titular="Hotel", tipo_cliente="COMERCIAL", sistema="RES"
    )

    await sembrar_operaciones(
        motor,
        [
            fila_tx(
                "OP-2026-000001",
                datetime(2026, 11, 10, 9, 0, 0),
                tipo="TRANSFERENCIA",
                origen=MARIANA,
                destino=HOTEL,
                importe=Decimal("200.00"),
                concepto="Antes del rango",
            ),
            fila_tx(
                "OP-2026-000002",
                datetime(2026, 11, 15, 10, 0, 0),
                tipo="DEPOSITO",
                origen=MARIANA,
                destino=MARIANA,
                importe=Decimal("500.00"),
                sistema="GEE",
                concepto="Depósito en rango",
            ),
            fila_tx(
                "OP-2026-000003",
                datetime(2026, 11, 16, 12, 0, 0),
                tipo="RETIRO",
                origen=MARIANA,
                destino=None,
                importe=Decimal("100.00"),
                concepto="Retiro en rango",
            ),
            fila_tx(
                "OP-2026-000004",
                datetime(2026, 11, 20, 16, 0, 0),
                tipo="TRANSFERENCIA",
                origen=HOTEL,
                destino=MARIANA,
                importe=Decimal("300.00"),
                concepto="Transferencia recibida en rango",
            ),
            fila_tx(
                "OP-2026-000005",
                datetime(2026, 11, 25, 18, 0, 0),
                tipo="TRANSFERENCIA",
                origen=MARIANA,
                destino=HOTEL,
                importe=Decimal("350.00"),
                concepto="Después de hasta",
            ),
        ],
        [
            fila_mov("OP-2026-000001", "RETIRO", MARIANA, Decimal("200.00"), Decimal("800.00")),
            fila_mov("OP-2026-000001", "DEPOSITO", HOTEL, Decimal("200.00"), Decimal("200.00")),
            fila_mov("OP-2026-000002", "DEPOSITO", MARIANA, Decimal("500.00"), Decimal("1300.00")),
            fila_mov("OP-2026-000003", "RETIRO", MARIANA, Decimal("100.00"), Decimal("1200.00")),
            fila_mov("OP-2026-000004", "RETIRO", HOTEL, Decimal("300.00"), Decimal("150.00")),
            fila_mov("OP-2026-000004", "DEPOSITO", MARIANA, Decimal("300.00"), Decimal("1500.00")),
            fila_mov("OP-2026-000005", "RETIRO", MARIANA, Decimal("350.00"), Decimal("1150.00")),
            fila_mov("OP-2026-000005", "DEPOSITO", HOTEL, Decimal("350.00"), Decimal("500.00")),
        ],
    )

    # Sin fechas: cubre los 5 movimientos (abonos=800, cargos=650 => 1000 + 800 - 650 = 1150).
    completo = simplejson.loads(
        (await cliente.get(f"{RUTA_CUENTAS}/{MARIANA}/movimientos")).text,
        parse_float=Decimal,
    )
    assert completo["periodo"] == {
        "desde": None,
        "hasta": None,
        "saldo_inicial": Decimal("1000.00"),
        "abonos": Decimal("800.00"),
        "cargos": Decimal("650.00"),
        "saldo_final": Decimal("1150.00"),
    }
    assert [m["folio_operacion"] for m in completo["movimientos"]] == [
        "OP-2026-000005",
        "OP-2026-000004",
        "OP-2026-000003",
        "OP-2026-000002",
        "OP-2026-000001",
    ]
    assert [m["contraparte"] for m in completo["movimientos"]] == [
        HOTEL,
        HOTEL,
        None,
        None,
        HOTEL,
    ]

    # Contraparte desde la cuenta destino también apunta a MARIANA.
    movs_hotel = simplejson.loads(
        (await cliente.get(f"{RUTA_CUENTAS}/{HOTEL}/movimientos")).text,
        parse_float=Decimal,
    )
    assert [m["contraparte"] for m in movs_hotel["movimientos"]] == [MARIANA, MARIANA, MARIANA]

    # Extremo único: solo `desde` (saldo_final coincide con saldo_actual) y solo `hasta`.
    solo_desde = simplejson.loads(
        (
            await cliente.get(
                f"{RUTA_CUENTAS}/{MARIANA}/movimientos",
                params={"desde": "2026-11-16"},
            )
        ).text,
        parse_float=Decimal,
    )
    assert solo_desde["periodo"] == {
        "desde": "2026-11-16",
        "hasta": None,
        "saldo_inicial": Decimal("1300.00"),
        "abonos": Decimal("300.00"),
        "cargos": Decimal("450.00"),
        "saldo_final": Decimal("1150.00"),
    }

    solo_hasta = simplejson.loads(
        (
            await cliente.get(
                f"{RUTA_CUENTAS}/{MARIANA}/movimientos",
                params={"hasta": "2026-11-16"},
            )
        ).text,
        parse_float=Decimal,
    )
    assert solo_hasta["periodo"] == {
        "desde": None,
        "hasta": "2026-11-16",
        "saldo_inicial": Decimal("1000.00"),
        "abonos": Decimal("500.00"),
        "cargos": Decimal("300.00"),
        "saldo_final": Decimal("1200.00"),
    }

    # Rango vacío intermedio con movimientos antes y después: inicial == final != saldo_actual.
    rango_vacio = simplejson.loads(
        (
            await cliente.get(
                f"{RUTA_CUENTAS}/{MARIANA}/movimientos",
                params={"desde": "2026-11-17", "hasta": "2026-11-19"},
            )
        ).text,
        parse_float=Decimal,
    )
    assert rango_vacio["total"] == 0
    assert rango_vacio["movimientos"] == []
    assert rango_vacio["periodo"] == {
        "desde": "2026-11-17",
        "hasta": "2026-11-19",
        "saldo_inicial": Decimal("1200.00"),
        "abonos": Decimal("0.00"),
        "cargos": Decimal("0.00"),
        "saldo_final": Decimal("1200.00"),
    }

    # Rango [2026-11-15, 2026-11-20] paginado (limite=1, desplazamiento=1):
    # el periodo usa el rango completo: inicial=800.00, abonos=800.00, cargos=100.00, final=1500.00.
    rango = simplejson.loads(
        (
            await cliente.get(
                f"{RUTA_CUENTAS}/{MARIANA}/movimientos",
                params={
                    "desde": "2026-11-15",
                    "hasta": "2026-11-20",
                    "limite": 1,
                    "desplazamiento": 1,
                },
            )
        ).text,
        parse_float=Decimal,
    )
    assert rango["total"] == 3
    assert rango["limite"] == 1
    assert rango["desplazamiento"] == 1
    assert rango["periodo"] == {
        "desde": "2026-11-15",
        "hasta": "2026-11-20",
        "saldo_inicial": Decimal("800.00"),
        "abonos": Decimal("800.00"),
        "cargos": Decimal("100.00"),
        "saldo_final": Decimal("1500.00"),
    }
    assert len(rango["movimientos"]) == 1
    assert rango["movimientos"][0] == {
        "folio_operacion": "OP-2026-000003",
        "fecha_hora": "2026-11-16T12:00:00-07:00",
        "tipo_movimiento": "RETIRO",
        "tipo_operacion": "RETIRO",
        "importe": Decimal("100.00"),
        "saldo_resultante": Decimal("1200.00"),
        "contraparte": None,
        "sistema_solicitante": "RES",
        "concepto": "Retiro en rango",
    }


async def test_movimientos_rechaza_desde_posterior_a_hasta_con_422(cuentas_del_pr8, cliente):
    respuesta = await cliente.get(
        f"{RUTA_CUENTAS}/{MARIANA}/movimientos",
        params={"desde": "2026-11-20", "hasta": "2026-11-15"},
    )

    assert respuesta.status_code == 422


async def test_detalle_y_movimientos_responden_503_si_falla_la_base(cliente_sin_bd):
    for ruta in (f"{RUTA_CUENTAS}/{MARIANA}", f"{RUTA_CUENTAS}/{MARIANA}/movimientos"):
        respuesta = await cliente_sin_bd.get(ruta)
        assert respuesta.status_code == 503
        assert respuesta.headers["cache-control"] == "no-store"
        assert respuesta.json()["error"] == "SERVICIO_NO_DISPONIBLE"


async def test_los_ajustes_del_banco_aparecen_y_el_periodo_cuadra(crear_cuenta, cliente):
    await crear_cuenta(MARIANA, saldo="1000.00")
    await ajustar_como_banco(cliente, MARIANA, "DEPOSITO", "500.00")
    await ajustar_como_banco(cliente, MARIANA, "RETIRO", "200.00")

    respuesta = await cliente.get(f"/api/cuentas/{MARIANA}/movimientos")

    assert respuesta.status_code == 200
    cuerpo = simplejson.loads(respuesta.text, use_decimal=True)
    assert [m["sistema_solicitante"] for m in cuerpo["movimientos"]] == ["BCO", "BCO"]
    assert [m["tipo_movimiento"] for m in cuerpo["movimientos"]] == ["RETIRO", "DEPOSITO"]
    periodo = cuerpo["periodo"]
    assert periodo["saldo_inicial"] + periodo["abonos"] - periodo["cargos"] == Decimal("1300.00")
    assert periodo["saldo_final"] == Decimal("1300.00")
