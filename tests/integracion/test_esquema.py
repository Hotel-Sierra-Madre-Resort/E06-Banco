import asyncio

import asyncpg
import pytest
from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from alembic import command
from app.modelos import Base
from tests.integracion.bd_pruebas import dsn_asyncpg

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

INSERTAR_CLIENTE = text(
    "INSERT INTO cliente (nombre, tipo_cliente, rfc, correo) "
    "VALUES ('Mariana Salcido Ruiz', 'GENERAL', 'SARM900101AB1', 'mariana@example.com') "
    "RETURNING id_cliente"
)


def transaccion(**cambios: object) -> dict[str, object]:
    return {
        "folio_operacion": "OP-2026-000001",
        "folio_solicitud": "RES-2026-000001",
        "sistema_solicitante": "RES",
        "tipo_operacion": "RETIRO",
        "estatus": "RECHAZADA",
        "codigo_rechazo": "R06",
        **cambios,
    }


INSERTAR_TRANSACCION = text(
    "INSERT INTO transaccion (folio_operacion, folio_solicitud, sistema_solicitante, "
    "tipo_operacion, estatus, codigo_rechazo, fecha_hora) VALUES (:folio_operacion, "
    ":folio_solicitud, :sistema_solicitante, :tipo_operacion, :estatus, :codigo_rechazo, now())"
)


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

    assert set(resultado.scalars()) == RESTRICCIONES_DEL_PR8


async def test_saldo_negativo_viola_ck_cuenta_saldo(motor):
    async with motor.begin() as conexion:
        id_cliente = (await conexion.execute(INSERTAR_CLIENTE)).scalar_one()

        with pytest.raises(IntegrityError, match="ck_cuenta_saldo"):
            await conexion.execute(
                text(
                    "INSERT INTO cuenta (numero_cuenta, id_cliente, saldo, fecha_apertura) "
                    "VALUES ('3514126802', :id_cliente, -0.01, current_date)"
                ),
                {"id_cliente": id_cliente},
            )


async def test_cuenta_nueva_queda_activa_y_en_cero(motor):
    async with motor.begin() as conexion:
        id_cliente = (await conexion.execute(INSERTAR_CLIENTE)).scalar_one()
        fila = (
            await conexion.execute(
                text(
                    "INSERT INTO cuenta (numero_cuenta, id_cliente, fecha_apertura) "
                    "VALUES ('3514126802', :id_cliente, current_date) RETURNING saldo, estatus"
                ),
                {"id_cliente": id_cliente},
            )
        ).one()

    assert (str(fila.saldo), fila.estatus) == ("0.00", "ACTIVA")


async def test_aprobada_con_codigo_de_rechazo_viola_ck_transaccion_estatus(motor):
    with pytest.raises(IntegrityError, match="ck_transaccion_estatus"):
        async with motor.begin() as conexion:
            await conexion.execute(INSERTAR_TRANSACCION, transaccion(estatus="APROBADA"))


async def test_rechazada_sin_codigo_viola_ck_transaccion_estatus(motor):
    with pytest.raises(IntegrityError, match="ck_transaccion_estatus"):
        async with motor.begin() as conexion:
            await conexion.execute(INSERTAR_TRANSACCION, transaccion(codigo_rechazo=None))


async def test_r06_admite_sistema_solicitante_nulo(motor):
    async with motor.begin() as conexion:
        await conexion.execute(INSERTAR_TRANSACCION, transaccion(sistema_solicitante=None))


async def test_sistema_solicitante_desconocido_viola_ck_transaccion_sistema(motor):
    with pytest.raises(IntegrityError, match="ck_transaccion_sistema"):
        async with motor.begin() as conexion:
            await conexion.execute(INSERTAR_TRANSACCION, transaccion(sistema_solicitante="XXX"))


async def test_folio_solicitud_repetido_viola_uk_transaccion_foliosolicitud(motor):
    async with motor.begin() as conexion:
        await conexion.execute(INSERTAR_TRANSACCION, transaccion())

    with pytest.raises(IntegrityError, match="uk_transaccion_foliosolicitud"):
        async with motor.begin() as conexion:
            otra = transaccion(folio_operacion="OP-2026-000002")
            await conexion.execute(INSERTAR_TRANSACCION, otra)


async def test_folio_operacion_seq_empieza_en_uno(motor):
    async with motor.connect() as conexion:
        primero = (await conexion.execute(text("SELECT nextval('folio_operacion_seq')"))).scalar()

    assert primero == 1


async def objetos_del_esquema(url: str) -> set[str]:
    conexion = await asyncpg.connect(dsn_asyncpg(url))
    try:
        filas = await conexion.fetch(
            "SELECT relname FROM pg_class "
            "WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'S')"
        )
    finally:
        await conexion.close()
    return {fila["relname"] for fila in filas}


def test_downgrade_a_base_deja_el_esquema_vacio(config_alembic, url_bd_pruebas):
    try:
        command.downgrade(config_alembic, "base")

        assert asyncio.run(objetos_del_esquema(url_bd_pruebas)) == {"alembic_version"}
    finally:
        command.upgrade(config_alembic, "head")
