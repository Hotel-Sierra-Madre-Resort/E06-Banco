"""Clientes y cuentas de prueba: `python -m app.semilla`. Repetirla no cambia los saldos."""

import asyncio
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine

from app.bd import crear_motor
from app.configuracion import obtener_configuracion
from app.dominio import EstatusCuenta, SistemaSolicitante, TipoCliente
from app.modelos import Cliente, Cuenta

FECHA_APERTURA = date(2026, 1, 1)
CON_FONDOS = Decimal("50000.00")
SALDO_BAJO = Decimal("100.00")
SIN_SALDO = Decimal("0.00")


@dataclass(frozen=True)
class CuentaSemilla:
    numero_cuenta: str
    saldo: Decimal
    estatus: EstatusCuenta = EstatusCuenta.ACTIVA


@dataclass(frozen=True)
class ClienteSemilla:
    rfc: str
    nombre: str
    tipo_cliente: TipoCliente
    cuentas: list[CuentaSemilla]

    @property
    def correo(self) -> str:
        return f"{self.rfc.lower()}@example.com"


CLIENTES_DEL_PR8 = [
    ClienteSemilla(
        "FICPR80000001",
        "Mariana Salcido Ruiz",
        TipoCliente.GENERAL,
        [
            CuentaSemilla("3514126802", Decimal("20000.00")),
            CuentaSemilla("3514126810", Decimal("5000.00"), EstatusCuenta.INACTIVA),
        ],
    ),
    ClienteSemilla(
        "FICPR80000002",
        "Luis Fernando Arce Molina",
        TipoCliente.GENERAL,
        [CuentaSemilla("7448067658", Decimal("1500.00"))],
    ),
    ClienteSemilla(
        "FICPR80000003",
        "Hotel Resort Sierra Madre",
        TipoCliente.COMERCIAL,
        [CuentaSemilla("8103021410", SIN_SALDO)],
    ),
]

# Por sistema: (receptora COMERCIAL, GENERAL con fondos, GENERAL con saldo bajo para R03).
CUENTAS_POR_SISTEMA = {
    SistemaSolicitante.RES: ("2047391856", "6620318475", "4185092736"),
    SistemaSolicitante.VST: ("5520190034", "1193833789", "3307518264"),
    SistemaSolicitante.VGS: ("7731045829", "2290463718", "9046271385"),
    SistemaSolicitante.SRE: ("4418720593", "8853016247", "1672938450"),
    SistemaSolicitante.SPA: ("6094582731", "3729104658", "5381627049"),
    SistemaSolicitante.GEE: ("9217463805", "4560281937", "7108354926"),
    SistemaSolicitante.GJA: ("1846093572", "6375920481", "2953817604"),
    SistemaSolicitante.CIO: ("8402736195", "5168049327", "3691524087"),
}


def clientes_del_sistema(sistema: SistemaSolicitante) -> list[ClienteSemilla]:
    receptora, con_fondos, saldo_bajo = CUENTAS_POR_SISTEMA[sistema]
    cuentas = [
        (TipoCliente.COMERCIAL, CuentaSemilla(receptora, SIN_SALDO)),
        (TipoCliente.GENERAL, CuentaSemilla(con_fondos, CON_FONDOS)),
        (TipoCliente.GENERAL, CuentaSemilla(saldo_bajo, SALDO_BAJO)),
    ]
    return [
        ClienteSemilla(
            f"FIC{sistema}{n:07d}", f"Titular pendiente {sistema} {n}", tipo_cliente, [cuenta]
        )
        for n, (tipo_cliente, cuenta) in enumerate(cuentas, start=1)
    ]


CLIENTES = CLIENTES_DEL_PR8 + [
    cliente for sistema in SistemaSolicitante for cliente in clientes_del_sistema(sistema)
]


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
    datos = {"id_cliente": id_cliente, "estatus": cuenta.estatus}
    consulta = insert(Cuenta).values(
        numero_cuenta=cuenta.numero_cuenta,
        saldo=cuenta.saldo,
        fecha_apertura=FECHA_APERTURA,
        **datos,
    )
    await conexion.execute(consulta.on_conflict_do_update(constraint="pk_cuenta", set_=datos))


async def cargar_semilla(motor: AsyncEngine) -> None:
    async with motor.begin() as conexion:
        for cliente in CLIENTES:
            id_cliente = await guardar_cliente(conexion, cliente)
            for cuenta in cliente.cuentas:
                await guardar_cuenta(conexion, cuenta, id_cliente)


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
