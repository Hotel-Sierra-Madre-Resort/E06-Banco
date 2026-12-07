import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

ROL_DE_LA_APP = "banco_app"


async def test_el_rol_de_la_app_no_es_superusuario_ni_puede_crear_roles_o_bases(motor):
    async with motor.connect() as conexion:
        fila = (
            await conexion.execute(
                text(
                    "SELECT rolsuper, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname = :r"
                ),
                {"r": ROL_DE_LA_APP},
            )
        ).one()

    assert tuple(fila) == (False, False, False)


async def test_el_rol_de_la_app_no_es_dueno_de_ninguna_tabla(motor):
    async with motor.connect() as conexion:
        propias = await conexion.scalar(
            text("SELECT count(*) FROM pg_tables WHERE tableowner = :r"), {"r": ROL_DE_LA_APP}
        )

    assert propias == 0


@pytest.mark.parametrize(
    "sentencia",
    [
        "DROP TABLE cuenta",
        "CREATE TABLE intrusa (id int)",
        "DELETE FROM transaccion",
        "UPDATE transaccion SET concepto = 'x'",
        "DELETE FROM movimiento",
        "INSERT INTO cliente (nombre, tipo_cliente, rfc, correo) "
        "VALUES ('x', 'GENERAL', 'XAXX010101000', 'x@example.com')",
        "INSERT INTO cuenta (numero_cuenta, id_cliente, fecha_apertura) "
        "VALUES ('0000000000', 1, '2026-01-01')",
        "DELETE FROM codigo_rechazo",
        "INSERT INTO codigo_rechazo (codigo, motivo) VALUES ('R99', 'x')",
        "UPDATE codigo_rechazo SET motivo = 'x'",
        "UPDATE movimiento SET importe = 1",
        "ALTER SEQUENCE folio_operacion_2026_seq RESTART",
        "SELECT setval('folio_operacion_2026_seq', 1)",
        "UPDATE cuenta SET estatus = 'INACTIVA'",
        "UPDATE cuenta SET id_cliente = 1",
        "UPDATE cuenta SET sistema = 'RES'",
        "UPDATE cuenta SET visible_en_consultas = false",
    ],
)
async def test_el_rol_de_la_app_no_puede_cambiar_el_esquema_ni_borrar_datos(motor, sentencia):
    with pytest.raises(DBAPIError, match="permission denied|must be owner"):
        async with motor.begin() as conexion:
            await conexion.execute(text(f"SET LOCAL ROLE {ROL_DE_LA_APP}"))
            await conexion.execute(text(sentencia))


async def test_la_app_atiende_con_el_rol_de_la_app(app):
    async with app.state.fabrica_sesiones() as sesion:
        assert await sesion.scalar(text("SELECT current_user")) == ROL_DE_LA_APP


async def test_el_rol_de_la_app_solo_puede_cambiar_el_saldo_de_una_cuenta(motor):
    async with motor.begin() as conexion:
        await conexion.execute(text(f"SET LOCAL ROLE {ROL_DE_LA_APP}"))
        await conexion.execute(text("UPDATE cuenta SET saldo = saldo"))


async def test_el_rol_de_la_app_puede_usar_todas_las_secuencias_de_folios(motor):
    async with motor.connect() as conexion:
        sin_permiso = await conexion.scalar(
            text(
                "SELECT count(*) FROM pg_sequences WHERE sequencename LIKE 'folio_operacion_%_seq' "
                "AND NOT has_sequence_privilege(:r, sequencename, 'USAGE')"
            ),
            {"r": ROL_DE_LA_APP},
        )
        total = await conexion.scalar(
            text(
                "SELECT count(*) FROM pg_sequences WHERE sequencename LIKE 'folio_operacion_%_seq'"
            )
        )

    assert (total, sin_permiso) == (5, 0)


async def test_el_rol_de_la_app_puede_consultar_movimientos_y_codigos_de_rechazo(motor):
    async with motor.begin() as conexion:
        await conexion.execute(text(f"SET LOCAL ROLE {ROL_DE_LA_APP}"))
        movimientos = await conexion.scalar(text("SELECT count(*) FROM movimiento"))
        codigos = await conexion.scalar(text("SELECT count(*) FROM codigo_rechazo"))

    assert movimientos == 0
    assert codigos == 6


async def test_el_rol_de_la_app_puede_leer_sistema_y_visibilidad_de_cuentas(motor):
    async with motor.begin() as conexion:
        await conexion.execute(text(f"SET LOCAL ROLE {ROL_DE_LA_APP}"))
        filas = list(
            await conexion.execute(text("SELECT sistema, visible_en_consultas FROM cuenta LIMIT 1"))
        )

    assert filas == []
