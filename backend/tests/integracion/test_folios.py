import asyncio
import logging
from datetime import datetime
from decimal import Decimal

import pytest
from alembic import command
from sqlalchemy import text

from app.servicios import procesador
from tests.integracion.bd_pruebas import conectar
from tests.integracion.datos import MARIANA, contar, enviar, saldo, solicitud


def procesar_en(monkeypatch, momento: datetime) -> None:
    monkeypatch.setattr(procesador, "ahora_en_hermosillo", lambda: momento)


# --- numeración por año ---


async def test_cada_anio_empieza_su_propia_numeracion(cliente, monkeypatch):
    procesar_en(monkeypatch, datetime(2026, 12, 31, 23, 59, 59))
    fin_de_anio = await enviar(cliente, solicitud(folio_solicitud="RES-2026-000001", importe=0))
    procesar_en(monkeypatch, datetime(2027, 1, 1, 0, 0, 0))
    inicio_de_anio = await enviar(cliente, solicitud(folio_solicitud="RES-2027-000001", importe=0))

    assert fin_de_anio.json()["folio_operacion"] == "OP-2026-000001"
    assert inicio_de_anio.json()["folio_operacion"] == "OP-2027-000001"


async def test_anio_sin_secuencia_responde_503_y_nombra_la_secuencia_en_el_log(
    cliente, monkeypatch, caplog
):
    procesar_en(monkeypatch, datetime(2031, 1, 1, 0, 0, 0))

    with caplog.at_level(logging.ERROR):
        respuesta = await enviar(cliente, solicitud(importe=0))

    assert respuesta.status_code == 503
    assert respuesta.json()["error"] == "SERVICIO_NO_DISPONIBLE"
    assert any("folio_operacion_2031_seq" in (r.exc_text or "") for r in caplog.records)


async def test_anio_con_la_secuencia_agotada_responde_503(cliente, motor, monkeypatch):
    async with motor.begin() as conexion:
        await conexion.execute(text("SELECT setval('folio_operacion_2026_seq', 999999)"))
    procesar_en(monkeypatch, datetime(2026, 6, 1, 12, 0, 0))

    respuesta = await enviar(cliente, solicitud(importe=0))

    assert respuesta.status_code == 503


async def test_secuencia_agotada_no_registra_ni_mueve_saldos_y_queda_en_el_log(
    cliente, motor, monkeypatch, caplog, cuentas_del_pr8
):
    async with motor.begin() as conexion:
        await conexion.execute(text("SELECT setval('folio_operacion_2026_seq', 999999)"))
    procesar_en(monkeypatch, datetime(2026, 6, 1, 12, 0, 0))

    with caplog.at_level(logging.ERROR):
        respuesta = await enviar(cliente, solicitud())

    assert respuesta.status_code == 503
    assert await contar(motor, "transaccion") == 0
    assert await saldo(motor, MARIANA) == Decimal("20000.00")
    assert any("folio_operacion_2026_seq" in (r.exc_text or "") for r in caplog.records)


# --- migración con folios existentes ---

FOLIOS_PREVIOS = ["OP-2026-000004", "OP-2026-000005", "OP-2027-000002"]


async def insertar_transacciones(url: str, folios: list[str]) -> None:
    async with conectar(url) as conexion:
        await conexion.executemany(
            "INSERT INTO transaccion (folio_operacion, tipo_operacion, estatus, "
            "codigo_rechazo, fecha_hora) VALUES ($1, 'RETIRO', 'RECHAZADA', 'R06', now())",
            [(folio,) for folio in folios],
        )


async def siguiente(url: str, secuencia: str) -> int:
    async with conectar(url) as conexion:
        return await conexion.fetchval(f"SELECT nextval('{secuencia}')")


@pytest.fixture
def base_en_la_migracion_inicial(config_alembic, url_bd_pruebas):
    command.downgrade(config_alembic, "0001")
    asyncio.run(insertar_transacciones(url_bd_pruebas, FOLIOS_PREVIOS))
    yield
    command.upgrade(config_alembic, "head")


def test_la_migracion_continua_cada_anio_despues_de_sus_folios_existentes(
    base_en_la_migracion_inicial, config_alembic, url_bd_pruebas
):
    command.upgrade(config_alembic, "head")

    assert asyncio.run(siguiente(url_bd_pruebas, "folio_operacion_2026_seq")) == 6
    assert asyncio.run(siguiente(url_bd_pruebas, "folio_operacion_2027_seq")) == 3
    assert asyncio.run(siguiente(url_bd_pruebas, "folio_operacion_2028_seq")) == 1


def test_el_downgrade_restaura_la_secuencia_global_despues_del_mayor_folio(
    base_en_la_migracion_inicial, config_alembic, url_bd_pruebas
):
    command.upgrade(config_alembic, "head")
    command.downgrade(config_alembic, "0001")

    assert asyncio.run(siguiente(url_bd_pruebas, "folio_operacion_seq")) == 6
