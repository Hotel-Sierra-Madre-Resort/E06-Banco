import re
from decimal import Decimal

from sqlalchemy import text

from app.dominio import SistemaSolicitante
from app.esquemas import EJEMPLOS_SOLTRANSF
from app.semilla import CUENTAS_POR_SISTEMA, cargar_semilla
from tests.integracion.datos import MARIANA, contar, enviar, saldo

NOMBRES_DEL_PR8 = {"Mariana Salcido Ruiz", "Luis Fernando Arce Molina", "Hotel Resort Sierra Madre"}
MARCADOR = re.compile(rf"Titular pendiente ({'|'.join(SistemaSolicitante)}) [0-9]+")


async def consultar(motor, sql: str) -> list:
    async with motor.connect() as conexion:
        return list(await conexion.execute(text(sql)))


async def test_carga_28_cuentas(motor):
    await cargar_semilla(motor)

    assert await contar(motor, "cuenta") == 28


async def test_cargarla_dos_veces_no_duplica_ni_cambia_saldos(motor):
    await cargar_semilla(motor)
    async with motor.begin() as conexion:
        await conexion.execute(
            text("UPDATE cuenta SET saldo = 1.00 WHERE numero_cuenta = :n"), {"n": MARIANA}
        )

    await cargar_semilla(motor)

    assert await contar(motor, "cuenta") == 28
    assert await saldo(motor, MARIANA) == Decimal("1.00")


async def test_cada_sistema_tiene_una_comercial_y_dos_generales(motor):
    await cargar_semilla(motor)

    tipo_por_cuenta = dict(
        await consultar(
            motor,
            "SELECT numero_cuenta, tipo_cliente FROM cuenta JOIN cliente USING (id_cliente)",
        )
    )
    for sistema, cuentas in CUENTAS_POR_SISTEMA.items():
        tipos = [tipo_por_cuenta.get(numero) for numero in cuentas]
        assert tipos == ["COMERCIAL", "GENERAL", "GENERAL"], sistema


async def test_cargarla_de_nuevo_restaura_el_nombre_del_cliente(motor):
    await cargar_semilla(motor)
    async with motor.begin() as conexion:
        await conexion.execute(
            text(
                "UPDATE cliente SET nombre = 'Otro nombre' "
                "WHERE id_cliente = (SELECT id_cliente FROM cuenta WHERE numero_cuenta = :n)"
            ),
            {"n": MARIANA},
        )

    await cargar_semilla(motor)

    nombres = await consultar(
        motor,
        "SELECT nombre FROM cliente JOIN cuenta USING (id_cliente) "
        f"WHERE numero_cuenta = '{MARIANA}'",
    )
    assert nombres == [("Mariana Salcido Ruiz",)]


async def test_incluye_una_cuenta_inactiva(motor):
    await cargar_semilla(motor)

    assert await consultar(motor, "SELECT 1 FROM cuenta WHERE estatus = 'INACTIVA'") == [(1,)]


async def test_no_inventa_nombres_de_personas(motor):
    await cargar_semilla(motor)

    nombres = {nombre for (nombre,) in await consultar(motor, "SELECT nombre FROM cliente")}
    inventados = {n for n in nombres - NOMBRES_DEL_PR8 if not MARCADOR.fullmatch(n)}
    assert inventados == set()


async def test_los_ejemplos_del_contrato_dan_aprobada_y_r03(motor, cliente):
    await cargar_semilla(motor)

    transferencia = await enviar(cliente, EJEMPLOS_SOLTRANSF["transferencia"]["value"])
    sin_fondos = await enviar(cliente, EJEMPLOS_SOLTRANSF["fondos_insuficientes"]["value"])

    assert transferencia.json()["estatus"] == "APROBADA"
    assert sin_fondos.json()["codigo_rechazo"] == "R03"
