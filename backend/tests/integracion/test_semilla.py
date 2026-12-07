from decimal import Decimal

from sqlalchemy import text

from app.esquemas import EJEMPLOS_SOLTRANSF
from app.semilla import (
    CLIENTES,
    CLIENTES_DE_LA_DOCENTE,
    CLIENTES_DEL_PR8,
    CUENTAS_RETIRADAS,
    SISTEMAS,
    cargar_semilla,
)
from tests.integracion.datos import MARIANA, contar, enviar, saldo, solicitud

NOMBRES_DEL_PR8 = {"Mariana Salcido Ruiz", "Luis Fernando Arce Molina", "Hotel Resort Sierra Madre"}
NOMBRES_DE_LA_DOCENTE = {"Regina Castañeda Olvera", "Consultoría Tech"}
# Líderes de los 8 equipos que se conectan con el Banco y nombres de sus áreas.
TITULARES_POR_SISTEMA = {
    "RES": ("Ángel Antonio Apáez Acuña", "Gestión de Reservas (RES)"),
    "VST": ("Héctor Alberto Ramos Parra", "Venta de Servicios Turísticos (VST)"),
    "VGS": ("Jose Fernando Molinares Rosas", "Venta y Gestión de Souvenirs (VGS)"),
    "SRE": ("Jesús Ángel Flores Brockman", "Servicio de Restaurante (SRE)"),
    "SPA": ("Juan Ramón Molinares Gutiérrez", "Gestión de Spa (SPA)"),
    "GEE": ("Marte López", "Gestión y Ejecución de Eventos (GEE)"),
    "GJA": ("Cristian Jair Alcantar Cienfuegos", "Gestión de Juegos y Apuestas del Casino (GJA)"),
    "CIO": ("Fernando Symonds Ortiz", "Servicio de Recepción (CIO)"),
}


async def consultar(motor, sql: str) -> list:
    async with motor.connect() as conexion:
        return list(await conexion.execute(text(sql)))


async def test_carga_22_cuentas(motor):
    await cargar_semilla(motor)

    assert await contar(motor, "cuenta") == 22


async def test_cargarla_dos_veces_no_duplica_ni_cambia_saldos(motor):
    await cargar_semilla(motor)
    async with motor.begin() as conexion:
        await conexion.execute(
            text("UPDATE cuenta SET saldo = 1.00 WHERE numero_cuenta = :n"), {"n": MARIANA}
        )

    await cargar_semilla(motor)

    assert await contar(motor, "cuenta") == 22
    assert await saldo(motor, MARIANA) == Decimal("1.00")


async def insertar_cliente(motor, rfc: str, nombre: str) -> int:
    async with motor.begin() as conexion:
        return await conexion.scalar(
            text(
                "INSERT INTO cliente (nombre, tipo_cliente, rfc, correo) "
                "VALUES (:nombre, 'GENERAL', :rfc, 'x@example.com') RETURNING id_cliente"
            ),
            {"nombre": nombre, "rfc": rfc},
        )


async def insertar_cuenta(motor, numero: str, id_cliente: int, saldo: str) -> None:
    async with motor.begin() as conexion:
        await conexion.execute(
            text(
                "INSERT INTO cuenta (numero_cuenta, id_cliente, saldo, fecha_apertura) "
                "VALUES (:numero, :id_cliente, :saldo, '2026-01-01')"
            ),
            {"numero": numero, "id_cliente": id_cliente, "saldo": Decimal(saldo)},
        )


async def titulares_por_cuenta(motor) -> dict[str, tuple[int, str, str]]:
    filas = await consultar(
        motor,
        "SELECT numero_cuenta, id_cliente, nombre, tipo_cliente "
        "FROM cuenta JOIN cliente USING (id_cliente)",
    )
    return {numero: (id_cliente, nombre, tipo) for numero, id_cliente, nombre, tipo in filas}


async def test_cada_sistema_tiene_su_comercial_a_nombre_del_area_y_una_general_del_lider(motor):
    await cargar_semilla(motor)

    titulares = await titulares_por_cuenta(motor)
    for sistema in SISTEMAS:
        lider, area = TITULARES_POR_SISTEMA[sistema.sistema]
        assert titulares[sistema.receptora][1:] == (area, "COMERCIAL"), sistema.sistema
        assert titulares[sistema.con_fondos][1:] == (lider, "GENERAL"), sistema.sistema


async def test_cada_cliente_de_la_semilla_tiene_una_sola_cuenta_salvo_mariana(motor):
    await cargar_semilla(motor)

    filas = await consultar(
        motor,
        "SELECT nombre, count(*) FROM cuenta JOIN cliente USING (id_cliente) "
        "GROUP BY nombre HAVING count(*) > 1",
    )
    assert [tuple(fila) for fila in filas] == [("Mariana Salcido Ruiz", 2)]


async def test_no_queda_ningun_titular_pendiente(motor):
    await cargar_semilla(motor)

    pendientes = await consultar(
        motor, "SELECT nombre FROM cliente WHERE nombre LIKE 'Titular pendiente%'"
    )
    assert pendientes == []


async def test_cargarla_sobre_la_semilla_anterior_reasigna_cuentas_y_borra_los_marcadores(motor):
    id_anterior = await insertar_cliente(motor, "FICRES0000003", "Titular pendiente RES 3")
    await insertar_cuenta(motor, "6620318475", id_anterior, "77.00")

    await cargar_semilla(motor)

    assert (await titulares_por_cuenta(motor))["6620318475"][1] == "Ángel Antonio Apáez Acuña"
    assert await saldo(motor, "6620318475") == Decimal("77.00")
    assert await consultar(motor, "SELECT 1 FROM cliente WHERE rfc = 'FICRES0000003'") == []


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


async def test_la_unica_cuenta_inactiva_es_la_del_pr8(motor):
    await cargar_semilla(motor)

    inactivas = await consultar(
        motor, "SELECT numero_cuenta FROM cuenta WHERE estatus = 'INACTIVA' ORDER BY 1"
    )
    assert inactivas == [("3514126810",)]


async def test_carga_las_cuentas_de_la_docente_con_titulares_y_correos_ficticios(motor):
    await cargar_semilla(motor)

    filas = await consultar(
        motor,
        "SELECT numero_cuenta, nombre, tipo_cliente, rfc, correo, saldo, estatus "
        "FROM cuenta JOIN cliente USING (id_cliente) "
        "WHERE rfc IN ('FICM000101AA1', 'FCV000101AA1') ORDER BY rfc DESC, saldo DESC",
    )
    fisica = ("Regina Castañeda Olvera", "GENERAL", "FICM000101AA1", "regina.castaneda@example.com")
    moral = (
        "Consultoría Tech",
        "COMERCIAL",
        "FCV000101AA1",
        "contacto.consultoriatech@example.com",
    )
    assert [tuple(fila) for fila in filas] == [
        ("7044102836", *fisica, Decimal("50000.00"), "ACTIVA"),
        ("1169069898", *moral, Decimal("50000.00"), "ACTIVA"),
    ]


async def test_borra_las_cuentas_retiradas_que_no_tienen_movimientos(motor):
    id_lider = await insertar_cliente(motor, "FICRES0000002", "Ángel Antonio Apáez Acuña")
    for numero in CUENTAS_RETIRADAS:
        await insertar_cuenta(motor, numero, id_lider, "100.00")

    await cargar_semilla(motor)

    numeros = {numero for (numero,) in await consultar(motor, "SELECT numero_cuenta FROM cuenta")}
    assert numeros.isdisjoint(CUENTAS_RETIRADAS)
    assert await contar(motor, "cuenta") == 22


async def test_conserva_una_cuenta_retirada_que_ya_tiene_movimientos(motor, cliente):
    id_lider = await insertar_cliente(motor, "FICRES0000002", "Ángel Antonio Apáez Acuña")
    await insertar_cuenta(motor, "4185092736", id_lider, "100.00")
    deposito = await enviar(
        cliente,
        solicitud(
            cuenta_origen="4185092736",
            cuenta_destino="4185092736",
            titular_origen="Ángel Antonio Apáez Acuña",
            importe=Decimal("50.00"),
        ),
    )
    assert deposito.json()["estatus"] == "APROBADA"

    await cargar_semilla(motor)

    assert await saldo(motor, "4185092736") == Decimal("150.00")


def test_ninguna_cuenta_retirada_sigue_en_la_semilla():
    numeros = {cuenta.numero_cuenta for cliente in CLIENTES for cuenta in cliente.cuentas}

    assert numeros.isdisjoint(CUENTAS_RETIRADAS)


async def test_no_borra_clientes_sin_cuentas_que_no_son_de_la_semilla(motor):
    await insertar_cliente(motor, "XAXX010101000", "Cliente dado de alta aparte")

    await cargar_semilla(motor)

    assert await consultar(motor, "SELECT 1 FROM cliente WHERE rfc = 'XAXX010101000'") == [(1,)]


async def test_no_borra_un_cliente_real_cuyo_rfc_empieza_con_fic(motor):
    await insertar_cliente(motor, "FICA800101AB1", "Cliente con RFC que empieza con FIC")

    await cargar_semilla(motor)

    assert await consultar(motor, "SELECT 1 FROM cliente WHERE rfc = 'FICA800101AB1'") == [(1,)]


async def test_no_borra_un_cliente_retirado_de_la_semilla_que_todavia_tiene_cuentas(motor):
    id_retirado = await insertar_cliente(motor, "FICRES0000009", "Cliente retirado")
    await insertar_cuenta(motor, "1234567890", id_retirado, "10.00")

    await cargar_semilla(motor)

    assert await consultar(motor, "SELECT 1 FROM cliente WHERE rfc = 'FICRES0000009'") == [(1,)]


async def test_solo_usa_nombres_del_pr8_de_la_docente_de_los_lideres_y_de_las_areas(motor):
    await cargar_semilla(motor)

    nombres = {nombre for (nombre,) in await consultar(motor, "SELECT nombre FROM cliente")}
    permitidos = (
        NOMBRES_DEL_PR8
        | NOMBRES_DE_LA_DOCENTE
        | {n for par in TITULARES_POR_SISTEMA.values() for n in par}
    )
    assert nombres == permitidos


async def test_los_ejemplos_del_contrato_dan_aprobada_y_r03(motor, cliente):
    await cargar_semilla(motor)

    transferencia = await enviar(cliente, EJEMPLOS_SOLTRANSF["transferencia"]["value"])
    sin_fondos = await enviar(cliente, EJEMPLOS_SOLTRANSF["fondos_insuficientes"]["value"])

    assert transferencia.json()["estatus"] == "APROBADA"
    assert sin_fondos.json()["codigo_rechazo"] == "R03"


async def test_asigna_sistema_y_visibilidad_a_las_22_cuentas(motor):
    await cargar_semilla(motor)

    filas = await consultar(
        motor, "SELECT numero_cuenta, sistema, visible_en_consultas FROM cuenta"
    )
    por_numero = {numero: (sistema, visible) for numero, sistema, visible in filas}

    assert len(por_numero) == 22
    for sistema in SISTEMAS:
        for numero in (sistema.receptora, sistema.con_fondos):
            assert por_numero[numero] == (sistema.sistema, True)

    for cliente_pr8 in CLIENTES_DEL_PR8:
        for cuenta in cliente_pr8.cuentas:
            assert por_numero[cuenta.numero_cuenta] == (None, True)

    for cliente_docente in CLIENTES_DE_LA_DOCENTE:
        for cuenta in cliente_docente.cuentas:
            assert por_numero[cuenta.numero_cuenta] == (None, True)


async def test_repetir_semilla_restaura_sistema_y_visibilidad_sin_cambiar_saldos(motor):
    await cargar_semilla(motor)
    async with motor.begin() as conexion:
        await conexion.execute(
            text(
                "UPDATE cuenta SET sistema = NULL, visible_en_consultas = false, saldo = 123.45 "
                "WHERE numero_cuenta = '2047391856'"
            )
        )
        await conexion.execute(
            text(
                "UPDATE cuenta SET sistema = 'RES', visible_en_consultas = false, saldo = 4321.00 "
                "WHERE numero_cuenta = '7044102836'"
            )
        )

    await cargar_semilla(motor)

    filas = await consultar(
        motor,
        "SELECT numero_cuenta, sistema, visible_en_consultas, saldo FROM cuenta "
        "WHERE numero_cuenta IN ('2047391856', '7044102836')",
    )
    por_numero = {
        numero: (sistema, visible, saldo_bd) for numero, sistema, visible, saldo_bd in filas
    }
    assert por_numero["2047391856"] == ("RES", True, Decimal("123.45"))
    assert por_numero["7044102836"] == (None, True, Decimal("4321.00"))
