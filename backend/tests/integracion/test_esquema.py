import asyncio
import logging
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path

import asyncpg
import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import insert, text
from sqlalchemy.exc import IntegrityError

from app.configuracion import obtener_configuracion
from app.modelos import Base
from tests.integracion.bd_pruebas import conectar

BACKEND = Path(__file__).resolve().parents[2]
LOGGER_CREADO_ANTES_DE_MIGRAR = logging.getLogger("app.prueba_de_migraciones")

TABLAS = Base.metadata.tables

RESTRICCIONES_DEL_PR8 = {
    "pk_cliente",
    "uk_cliente_rfc",
    "ck_cliente_tipo",
    "pk_cuenta",
    "fk_cuenta_cliente",
    "ck_cuenta_saldo",
    "ck_cuenta_estatus",
    "pk_codigorechazo",
    "pk_transaccion",
    "uk_transaccion_foliosolicitud",
    "fk_transaccion_codigorechazo",
    "ck_transaccion_sistema",
    "ck_transaccion_tipo",
    "ck_transaccion_estatus",
    "pk_movimiento",
    "fk_movimiento_transaccion",
    "fk_movimiento_cuenta",
    "ck_movimiento_tipo",
    "ck_movimiento_importe",
    "ck_movimiento_saldo",
}

RESTRICCIONES_ADICIONALES = {"ck_cuenta_sistema"}

FILAS_VALIDAS = {
    "cliente": {
        "id_cliente": 1,
        "nombre": "Mariana Salcido Ruiz",
        "tipo_cliente": "GENERAL",
        "rfc": "SARM900101AB1",
        "correo": "mariana@example.com",
    },
    "cuenta": {
        "numero_cuenta": "3514126802",
        "id_cliente": 1,
        "saldo": Decimal("100.00"),
        "estatus": "ACTIVA",
        "fecha_apertura": date(2026, 1, 1),
    },
    "transaccion": {
        "folio_operacion": "OP-2026-000001",
        "folio_solicitud": "RES-2026-000001",
        "sistema_solicitante": "RES",
        "tipo_operacion": "RETIRO",
        "cuenta_origen": "3514126802",
        "importe": Decimal("10.00"),
        "estatus": "APROBADA",
        "codigo_rechazo": None,
        "fecha_hora": datetime(2026, 11, 15, 9, 4, 12),
    },
    "movimiento": {
        "folio_operacion": "OP-2026-000001",
        "tipo_movimiento": "RETIRO",
        "numero_cuenta": "3514126802",
        "importe": Decimal("10.00"),
        "saldo_resultante": Decimal("90.00"),
    },
}

VIOLACIONES_DE_CHECK = [
    ("cliente", {"tipo_cliente": "OTRO"}, "ck_cliente_tipo"),
    ("cuenta", {"saldo": Decimal("-0.01")}, "ck_cuenta_saldo"),
    ("cuenta", {"estatus": "CERRADA"}, "ck_cuenta_estatus"),
    ("cuenta", {"sistema": "XXX"}, "ck_cuenta_sistema"),
    ("transaccion", {"sistema_solicitante": "XXX"}, "ck_transaccion_sistema"),
    ("transaccion", {"tipo_operacion": "PAGO"}, "ck_transaccion_tipo"),
    ("transaccion", {"codigo_rechazo": "R06"}, "ck_transaccion_estatus"),
    ("transaccion", {"estatus": "RECHAZADA"}, "ck_transaccion_estatus"),
    ("movimiento", {"tipo_movimiento": "CARGO"}, "ck_movimiento_tipo"),
    ("movimiento", {"importe": Decimal("0.00")}, "ck_movimiento_importe"),
    ("movimiento", {"saldo_resultante": Decimal("-0.01")}, "ck_movimiento_saldo"),
]


async def insertar_filas_validas(conexion, tabla_alterada=None, cambios=None):
    for tabla, fila in FILAS_VALIDAS.items():
        if tabla == tabla_alterada:
            fila = fila | cambios
        await conexion.execute(insert(TABLAS[tabla]).values(fila))


async def test_catalogo_de_rechazo_tiene_r01_a_r06(motor):
    async with motor.connect() as conexion:
        resultado = await conexion.execute(
            text("SELECT codigo FROM codigo_rechazo ORDER BY codigo")
        )

    assert resultado.scalars().all() == ["R01", "R02", "R03", "R04", "R05", "R06"]


async def test_modelos_y_migraciones_no_tienen_diferencias(motor):
    async with motor.connect() as conexion:
        diferencias = await conexion.run_sync(
            lambda sincrona: compare_metadata(MigrationContext.configure(sincrona), Base.metadata)
        )

    assert diferencias == []


async def test_restricciones_del_pr8_existen_con_sus_nombres(motor):
    async with motor.connect() as conexion:
        resultado = await conexion.execute(
            text(
                "SELECT conname FROM pg_constraint "
                "WHERE connamespace = 'public'::regnamespace AND contype IN ('p', 'u', 'f', 'c') "
                "AND conrelid <> 'alembic_version'::regclass"
            )
        )

    assert set(resultado.scalars()) == RESTRICCIONES_DEL_PR8 | RESTRICCIONES_ADICIONALES


async def test_filas_validas_de_las_cuatro_tablas_se_insertan(motor):
    async with motor.begin() as conexion:
        await insertar_filas_validas(conexion)


@pytest.mark.parametrize(
    ("tabla", "cambios", "restriccion"),
    VIOLACIONES_DE_CHECK,
    ids=[
        f"{restriccion}-{next(iter(cambios))}" for _, cambios, restriccion in VIOLACIONES_DE_CHECK
    ],
)
async def test_valor_invalido_viola_su_check(motor, tabla, cambios, restriccion):
    with pytest.raises(IntegrityError, match=restriccion):
        async with motor.begin() as conexion:
            await insertar_filas_validas(conexion, tabla, cambios)


async def test_cuenta_nueva_queda_activa_y_en_cero(motor):
    async with motor.begin() as conexion:
        await conexion.execute(insert(TABLAS["cliente"]).values(FILAS_VALIDAS["cliente"]))
        fila = (
            await conexion.execute(
                text(
                    "INSERT INTO cuenta (numero_cuenta, id_cliente, fecha_apertura) "
                    "VALUES ('3514126802', 1, current_date) RETURNING saldo, estatus"
                )
            )
        ).one()

    assert (fila.saldo, fila.estatus) == (Decimal("0.00"), "ACTIVA")


async def test_cuenta_nueva_queda_visible_y_sin_sistema(motor):
    async with motor.begin() as conexion:
        await conexion.execute(insert(TABLAS["cliente"]).values(FILAS_VALIDAS["cliente"]))
        fila = (
            await conexion.execute(
                text(
                    "INSERT INTO cuenta (numero_cuenta, id_cliente, fecha_apertura) "
                    "VALUES ('3514126802', 1, current_date) RETURNING sistema, visible_en_consultas"
                )
            )
        ).one()

    assert (fila.sistema, fila.visible_en_consultas) == (None, True)


async def test_r06_admite_sistema_solicitante_nulo(motor):
    r06_sin_sistema = FILAS_VALIDAS["transaccion"] | {
        "sistema_solicitante": None,
        "estatus": "RECHAZADA",
        "codigo_rechazo": "R06",
    }
    async with motor.begin() as conexion:
        await conexion.execute(insert(TABLAS["transaccion"]).values(r06_sin_sistema))
        guardado = await conexion.scalar(text("SELECT sistema_solicitante FROM transaccion"))

    assert guardado is None


async def test_transaccion_admite_al_banco_como_sistema_solicitante(motor):
    ajuste_del_banco = FILAS_VALIDAS["transaccion"] | {
        "folio_solicitud": "BCO-2026-000001",
        "sistema_solicitante": "BCO",
    }
    async with motor.begin() as conexion:
        await conexion.execute(insert(TABLAS["cliente"]).values(FILAS_VALIDAS["cliente"]))
        await conexion.execute(insert(TABLAS["cuenta"]).values(FILAS_VALIDAS["cuenta"]))
        await conexion.execute(insert(TABLAS["transaccion"]).values(ajuste_del_banco))
        guardado = await conexion.scalar(text("SELECT sistema_solicitante FROM transaccion"))

    assert guardado == "BCO"


async def test_cuenta_no_admite_al_banco_como_sistema(motor):
    with pytest.raises(IntegrityError, match="ck_cuenta_sistema"):
        async with motor.begin() as conexion:
            await conexion.execute(insert(TABLAS["cliente"]).values(FILAS_VALIDAS["cliente"]))
            cuenta_del_banco = FILAS_VALIDAS["cuenta"] | {"sistema": "BCO"}
            await conexion.execute(insert(TABLAS["cuenta"]).values(cuenta_del_banco))


async def test_folio_solicitud_repetido_viola_uk_transaccion_foliosolicitud(motor):
    transaccion = insert(TABLAS["transaccion"])
    async with motor.begin() as conexion:
        await conexion.execute(transaccion.values(FILAS_VALIDAS["transaccion"]))

    otra_con_el_mismo_folio = FILAS_VALIDAS["transaccion"] | {"folio_operacion": "OP-2026-000002"}
    with pytest.raises(IntegrityError, match="uk_transaccion_foliosolicitud"):
        async with motor.begin() as conexion:
            await conexion.execute(transaccion.values(otra_con_el_mismo_folio))


@pytest.mark.parametrize("anio", range(2026, 2031))
async def test_la_secuencia_de_folios_de_cada_anio_empieza_en_uno(motor, anio):
    async with motor.connect() as conexion:
        primero = await conexion.scalar(text(f"SELECT nextval('folio_operacion_{anio}_seq')"))

    assert primero == 1


def test_las_migraciones_no_desactivan_los_loggers_existentes():
    assert not LOGGER_CREADO_ANTES_DE_MIGRAR.disabled


async def objetos_del_esquema(url: str) -> set[str]:
    async with conectar(url) as conexion:
        filas = await conexion.fetch(
            "SELECT relname FROM pg_class "
            "WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'S')"
        )
    return {fila["relname"] for fila in filas}


def test_downgrade_a_base_deja_el_esquema_vacio(config_alembic, url_bd_pruebas):
    try:
        command.downgrade(config_alembic, "base")

        assert asyncio.run(objetos_del_esquema(url_bd_pruebas)) == {"alembic_version"}
    finally:
        command.upgrade(config_alembic, "head")


async def comprobar_downgrade_0005(url: str) -> None:
    async with conectar(url) as conexion:
        indice = await conexion.fetchval(
            "SELECT indexname FROM pg_indexes "
            "WHERE schemaname = 'public' AND indexname = 'ix_transaccion_fecha_hora'"
        )
        assert indice is None

        await conexion.execute("SET ROLE banco_app")
        for tabla in ("movimiento", "codigo_rechazo"):
            with pytest.raises(asyncpg.InsufficientPrivilegeError):
                await conexion.execute(f"SELECT 1 FROM {tabla} LIMIT 1")


def test_downgrade_0005_elimina_indice_y_revoca_select_a_banco_app(config_alembic, url_bd_pruebas):
    try:
        command.downgrade(config_alembic, "0004")
        asyncio.run(comprobar_downgrade_0005(url_bd_pruebas))
    finally:
        command.upgrade(config_alembic, "head")


async def comprobar_downgrade_0006(url: str) -> None:
    async with conectar(url) as conexion:
        indice = await conexion.fetchval(
            "SELECT indexname FROM pg_indexes "
            "WHERE schemaname = 'public' AND indexname = 'ix_movimiento_numero_cuenta'"
        )
        assert indice is None

        restriccion = await conexion.fetchval(
            "SELECT conname FROM pg_constraint "
            "WHERE connamespace = 'public'::regnamespace AND conname = 'ck_cuenta_sistema'"
        )
        assert restriccion is None

        columnas = await conexion.fetch(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_schema = 'public' AND table_name = 'cuenta' "
            "AND column_name IN ('sistema', 'visible_en_consultas')"
        )
        assert columnas == []


def test_downgrade_0006_elimina_columnas_restriccion_e_indice(config_alembic, url_bd_pruebas):
    try:
        command.downgrade(config_alembic, "0005")
        asyncio.run(comprobar_downgrade_0006(url_bd_pruebas))
    finally:
        command.upgrade(config_alembic, "head")


def test_las_migraciones_se_conectan_con_el_rol_dueno(monkeypatch, url_bd_pruebas):
    # Sin URL en alembic.ini, env.py la toma de la configuración: debe ser la del dueño.
    monkeypatch.setenv("URL_BD", "postgresql+asyncpg://nadie:nada@127.0.0.1:1/nada")
    monkeypatch.setenv("URL_BD_PROPIETARIO", url_bd_pruebas)
    obtener_configuracion.cache_clear()
    try:
        config = Config(BACKEND / "alembic.ini", attributes={"configurar_logging": False})
        command.current(config)
    finally:
        obtener_configuracion.cache_clear()


async def insertar_ajuste_del_banco(url: str) -> None:
    async with conectar(url) as conexion:
        await conexion.execute(
            "INSERT INTO transaccion (folio_operacion, folio_solicitud, sistema_solicitante, "
            "tipo_operacion, estatus, codigo_rechazo, fecha_hora) "
            "VALUES ('OP-2026-000001', 'BCO-2026-000001', 'BCO', 'DEPOSITO', 'RECHAZADA', "
            "'R01', now())"
        )


async def comprobar_downgrade_0007(url: str) -> None:
    async with conectar(url) as conexion:
        with pytest.raises(asyncpg.CheckViolationError, match="ck_transaccion_sistema"):
            await conexion.execute(
                "INSERT INTO transaccion (folio_operacion, sistema_solicitante, tipo_operacion, "
                "estatus, codigo_rechazo, fecha_hora) "
                "VALUES ('OP-2026-000002', 'BCO', 'DEPOSITO', 'RECHAZADA', 'R01', now())"
            )


def test_downgrade_0007_vuelve_a_los_ocho_sistemas(config_alembic, url_bd_pruebas):
    try:
        command.downgrade(config_alembic, "0006")
        asyncio.run(comprobar_downgrade_0007(url_bd_pruebas))
    finally:
        command.upgrade(config_alembic, "head")


def test_downgrade_0007_falla_si_ya_hay_ajustes_del_banco(config_alembic, url_bd_pruebas):
    asyncio.run(insertar_ajuste_del_banco(url_bd_pruebas))
    try:
        with pytest.raises(IntegrityError, match="ck_transaccion_sistema"):
            command.downgrade(config_alembic, "0006")
    finally:
        command.upgrade(config_alembic, "head")
