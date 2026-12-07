"""Clientes y cuentas de prueba: `python -m app.semilla`. Repetirla no cambia los saldos."""

import asyncio
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from sqlalchemy import delete, exists
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine

from app.bd import crear_motor
from app.configuracion import obtener_configuracion
from app.dominio import EstatusCuenta, SistemaSolicitante, TipoCliente
from app.modelos import Cliente, Cuenta, Movimiento

FECHA_APERTURA = date(2026, 1, 1)
CON_FONDOS = Decimal("50000.00")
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


# Cuentas de prueba que se entregan a la docente, con titulares y correos ficticios. Se ven en
# las consultas como las demás, pero no se publican en la guía.
CLIENTES_DE_LA_DOCENTE = [
    ClienteSemilla(
        "FICM000101AA1",
        "Regina Castañeda Olvera",
        TipoCliente.GENERAL,
        [CuentaSemilla("7044102836", CON_FONDOS)],
        "regina.castaneda@example.com",
    ),
    ClienteSemilla(
        "FCV000101AA1",
        "Consultoría Tech",
        TipoCliente.COMERCIAL,
        [CuentaSemilla("1169069898", CON_FONDOS)],
        "contacto.consultoriatech@example.com",
    ),
]


@dataclass(frozen=True)
class SistemaSemilla:
    """Cuentas de un sistema solicitante: la receptora del área y la del líder del equipo."""

    sistema: SistemaSolicitante
    lider: str
    area: str
    receptora: str
    con_fondos: str


SISTEMAS = [
    SistemaSemilla(
        SistemaSolicitante.RES,
        "Ángel Antonio Apáez Acuña",
        "Gestión de Reservas (RES)",
        receptora="2047391856",
        con_fondos="6620318475",
    ),
    SistemaSemilla(
        SistemaSolicitante.VST,
        "Héctor Alberto Ramos Parra",
        "Venta de Servicios Turísticos (VST)",
        receptora="5520190034",
        con_fondos="1193833789",
    ),
    SistemaSemilla(
        SistemaSolicitante.VGS,
        "Jose Fernando Molinares Rosas",
        "Venta y Gestión de Souvenirs (VGS)",
        receptora="7731045829",
        con_fondos="2290463718",
    ),
    SistemaSemilla(
        SistemaSolicitante.SRE,
        "Jesús Ángel Flores Brockman",
        "Servicio de Restaurante (SRE)",
        receptora="4418720593",
        con_fondos="8853016247",
    ),
    SistemaSemilla(
        SistemaSolicitante.SPA,
        "Juan Ramón Molinares Gutiérrez",
        "Gestión de Spa (SPA)",
        receptora="6094582731",
        con_fondos="3729104658",
    ),
    SistemaSemilla(
        SistemaSolicitante.GEE,
        "Marte López",
        "Gestión y Ejecución de Eventos (GEE)",
        receptora="9217463805",
        con_fondos="4560281937",
    ),
    SistemaSemilla(
        SistemaSolicitante.GJA,
        "Cristian Jair Alcantar Cienfuegos",
        "Gestión de Juegos y Apuestas del Casino (GJA)",
        receptora="1846093572",
        con_fondos="6375920481",
    ),
    SistemaSemilla(
        SistemaSolicitante.CIO,
        "Fernando Symonds Ortiz",
        "Servicio de Recepción (CIO)",
        receptora="8402736195",
        con_fondos="5168049327",
    ),
]


def clientes_del_sistema(sistema: SistemaSemilla) -> list[ClienteSemilla]:
    clave = sistema.sistema
    return [
        ClienteSemilla(
            f"FIC{clave}0000001",
            sistema.area,
            TipoCliente.COMERCIAL,
            [CuentaSemilla(sistema.receptora, SIN_SALDO, sistema=clave)],
        ),
        ClienteSemilla(
            f"FIC{clave}0000002",
            sistema.lider,
            TipoCliente.GENERAL,
            [CuentaSemilla(sistema.con_fondos, CON_FONDOS, sistema=clave)],
        ),
    ]


CLIENTES = (
    CLIENTES_DEL_PR8
    + CLIENTES_DE_LA_DOCENTE
    + [cliente for sistema in SISTEMAS for cliente in clientes_del_sistema(sistema)]
)

# Cuentas que la semilla creaba y ya no: las de saldo bajo de los líderes y las extra de los
# clientes de la docente. Cada cliente se queda solo con su cuenta con fondos.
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
    # pendiente" cuando las cuentas pasaron al líder. Solo se tocan RFC con su formato exacto.
    await conexion.execute(
        delete(Cliente).where(
            Cliente.rfc.regexp_match(PATRON_RFC_DE_LA_SEMILLA),
            Cliente.rfc.not_in([cliente.rfc for cliente in CLIENTES]),
            ~exists().where(Cuenta.id_cliente == Cliente.id_cliente),
        )
    )


async def cargar_semilla(motor: AsyncEngine) -> None:
    async with motor.begin() as conexion:
        for cliente in CLIENTES:
            id_cliente = await guardar_cliente(conexion, cliente)
            for cuenta in cliente.cuentas:
                await guardar_cuenta(conexion, cuenta, id_cliente)
        await borrar_cuentas_retiradas(conexion)
        await borrar_clientes_que_ya_no_estan_en_la_semilla(conexion)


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
