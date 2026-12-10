"""Clientes y cuentas de prueba: `python -m app.semilla`. Repetirla no cambia los saldos."""

import asyncio
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from sqlalchemy import delete, exists, or_
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine

from app.bd import crear_motor
from app.configuracion import obtener_configuracion
from app.dominio import EstatusCuenta, SistemaSolicitante, TipoCliente
from app.modelos import Cliente, Cuenta, Movimiento

FECHA_APERTURA = date(2026, 1, 1)
SALDO_INICIAL_CLIENTES = Decimal("100000.00")
SALDO_INICIAL_RECEPTORAS = Decimal("10000.00")
SIN_SALDO = Decimal("0.00")
# Los RFC ficticios de la semilla: "FIC" + "PR8" o la clave del sistema + 7 dígitos.
PATRON_RFC_DE_LA_SEMILLA = rf"^FIC(PR8|{'|'.join(SistemaSolicitante)})[0-9]{{7}}$"


@dataclass(frozen=True)
class CuentaSemilla:
    numero_cuenta: str
    saldo: Decimal
    estatus: EstatusCuenta = EstatusCuenta.ACTIVA
    sistema: SistemaSolicitante | None = None
    visible_en_consultas: bool = True


@dataclass(frozen=True)
class ClienteSemilla:
    rfc: str
    nombre: str
    tipo_cliente: TipoCliente
    cuentas: list[CuentaSemilla]
    correo_registrado: str | None = None

    @property
    def correo(self) -> str:
        return self.correo_registrado or f"{self.rfc.lower()}@example.com"


CLIENTES_DEL_PR8 = [
    ClienteSemilla(
        "FICPR80000001",
        "Mariana Salcido Ruiz",
        TipoCliente.GENERAL,
        [
            CuentaSemilla("3514126802", SALDO_INICIAL_CLIENTES),
            CuentaSemilla("3514126829", Decimal("1500.00")),
            CuentaSemilla("3514126810", Decimal("5000.00"), EstatusCuenta.INACTIVA),
        ],
    ),
    ClienteSemilla(
        "FICPR80000003",
        "Hotel Resort Sierra Madre",
        TipoCliente.COMERCIAL,
        [CuentaSemilla("8103021410", SIN_SALDO)],
    ),
]


# Cliente de prueba que se entrega a la docente, con correo ficticio. Se ve en las consultas
# como los demás, pero no se publica en la guía.
CLIENTES_DE_LA_DOCENTE = [
    ClienteSemilla(
        "FCV000101AA1",
        "Consultoría Tech",
        TipoCliente.COMERCIAL,
        [CuentaSemilla("1169069898", SALDO_INICIAL_CLIENTES)],
        "contacto.consultoriatech@example.com",
    ),
]


@dataclass(frozen=True)
class SistemaSemilla:
    """Cuenta receptora del área de un sistema solicitante."""

    sistema: SistemaSolicitante
    area: str
    receptora: str


SISTEMAS = [
    SistemaSemilla(SistemaSolicitante.RES, "Gestión de Reservas (RES)", "2047391856"),
    SistemaSemilla(SistemaSolicitante.VST, "Venta de Servicios Turísticos (VST)", "5520190034"),
    SistemaSemilla(SistemaSolicitante.VGS, "Venta y Gestión de Souvenirs (VGS)", "7731045829"),
    SistemaSemilla(SistemaSolicitante.SRE, "Servicio de Restaurante (SRE)", "4418720593"),
    SistemaSemilla(SistemaSolicitante.SPA, "Gestión de Spa (SPA)", "6094582731"),
    SistemaSemilla(SistemaSolicitante.GEE, "Gestión y Ejecución de Eventos (GEE)", "9217463805"),
    SistemaSemilla(
        SistemaSolicitante.GJA, "Gestión de Juegos y Apuestas del Casino (GJA)", "1846093572"
    ),
    SistemaSemilla(SistemaSolicitante.CIO, "Servicio de Recepción (CIO)", "8402736195"),
]


def cliente_del_sistema(sistema: SistemaSemilla) -> ClienteSemilla:
    return ClienteSemilla(
        f"FIC{sistema.sistema}0000001",
        sistema.area,
        TipoCliente.COMERCIAL,
        [CuentaSemilla(sistema.receptora, SALDO_INICIAL_RECEPTORAS, sistema=sistema.sistema)],
    )


CLIENTES = CLIENTES_DEL_PR8 + CLIENTES_DE_LA_DOCENTE + [cliente_del_sistema(s) for s in SISTEMAS]
CUENTAS_DE_LA_SEMILLA = {
    cuenta.numero_cuenta: cuenta for cliente in CLIENTES for cuenta in cliente.cuentas
}

# Cuentas que la semilla creaba y ya no: las de saldo bajo y las de cliente con fondos de los
# líderes, las extra de los clientes de la docente, la de Regina Castañeda Olvera y la de Luis
# Fernando Arce Molina. Del escenario de prueba solo quedan Mariana, Consultoría Tech, el hotel
# y las receptoras.
CUENTAS_RETIRADAS = [
    "4185092736",
    "3307518264",
    "9046271385",
    "1672938450",
    "5381627049",
    "7108354926",
    "2953817604",
    "3691524087",
    "4021379037",
    "4123822407",
    "6079059666",
    "6620318475",
    "1193833789",
    "2290463718",
    "8853016247",
    "3729104658",
    "4560281937",
    "6375920481",
    "5168049327",
    "7044102836",
    "7448067658",
]
# Clientes retirados cuyo RFC no sigue el patrón de la semilla.
RFC_RETIRADOS = ["FICM000101AA1"]


async def guardar_cliente(conexion: AsyncConnection, cliente: ClienteSemilla) -> int:
    datos = {
        "nombre": cliente.nombre,
        "tipo_cliente": cliente.tipo_cliente,
        "correo": cliente.correo,
    }
    consulta = insert(Cliente).values(rfc=cliente.rfc, **datos)
    return await conexion.scalar(
        consulta.on_conflict_do_update(constraint="uk_cliente_rfc", set_=datos).returning(
            Cliente.id_cliente
        )
    )


async def guardar_cuenta(conexion: AsyncConnection, cuenta: CuentaSemilla, id_cliente: int) -> None:
    datos = {
        "id_cliente": id_cliente,
        "estatus": cuenta.estatus,
        "sistema": cuenta.sistema,
        "visible_en_consultas": cuenta.visible_en_consultas,
    }
    consulta = insert(Cuenta).values(
        numero_cuenta=cuenta.numero_cuenta,
        saldo=cuenta.saldo,
        fecha_apertura=FECHA_APERTURA,
        **datos,
    )
    await conexion.execute(consulta.on_conflict_do_update(constraint="pk_cuenta", set_=datos))


async def borrar_cuentas_retiradas(conexion: AsyncConnection) -> None:
    # Una cuenta con movimientos no se borra: la llave foránea de movimiento lo impediría.
    await conexion.execute(
        delete(Cuenta).where(
            Cuenta.numero_cuenta.in_(CUENTAS_RETIRADAS),
            ~exists().where(Movimiento.numero_cuenta == Cuenta.numero_cuenta),
        )
    )


async def borrar_clientes_que_ya_no_estan_en_la_semilla(conexion: AsyncConnection) -> None:
    # Al cambiar la semilla, un cliente suyo puede quedarse sin cuentas, como los "Titular
    # pendiente" cuando las cuentas pasaron al líder. Solo se tocan RFC con su formato exacto
    # o retirados a propósito.
    await conexion.execute(
        delete(Cliente).where(
            or_(Cliente.rfc.regexp_match(PATRON_RFC_DE_LA_SEMILLA), Cliente.rfc.in_(RFC_RETIRADOS)),
            Cliente.rfc.not_in([cliente.rfc for cliente in CLIENTES]),
            ~exists().where(Cuenta.id_cliente == Cliente.id_cliente),
        )
    )


async def aplicar_semilla(conexion: AsyncConnection) -> None:
    for cliente in CLIENTES:
        id_cliente = await guardar_cliente(conexion, cliente)
        for cuenta in cliente.cuentas:
            await guardar_cuenta(conexion, cuenta, id_cliente)
    await borrar_cuentas_retiradas(conexion)
    await borrar_clientes_que_ya_no_estan_en_la_semilla(conexion)


async def cargar_semilla(motor: AsyncEngine) -> None:
    async with motor.begin() as conexion:
        await aplicar_semilla(conexion)


async def main() -> None:
    configuracion = obtener_configuracion()
    motor = crear_motor(
        configuracion.url_de_propietario(),
        configuracion.timeout_bloqueo_ms,
        configuracion.timeout_consulta_ms,
    )
    try:
        await cargar_semilla(motor)
    finally:
        await motor.dispose()


if __name__ == "__main__":
    asyncio.run(main())
