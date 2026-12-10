"""Deja la base igual que la semilla recién cargada: `python -m app.reinicio --confirmar`.

Borra todo el historial de transacciones y movimientos, las cuentas y los clientes que no son de
la semilla, devuelve cada cuenta a su saldo inicial y reinicia los folios de operación.
"""

import argparse
import asyncio
import sys
from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy import delete, func, select, text, update
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine

from app.bd import crear_motor
from app.configuracion import obtener_configuracion
from app.modelos import Cliente, Cuenta, Transaccion
from app.semilla import CLIENTES, CUENTAS_DE_LA_SEMILLA, aplicar_semilla


@dataclass(frozen=True)
class ResumenReinicio:
    transacciones_borradas: int
    cuentas: list[tuple[str, str, Decimal]]


async def borrar_historial(conexion: AsyncConnection) -> int:
    borradas = await conexion.scalar(select(func.count()).select_from(Transaccion))
    await conexion.execute(text("TRUNCATE movimiento, transaccion"))
    return borradas


async def borrar_lo_que_no_es_de_la_semilla(conexion: AsyncConnection) -> None:
    await conexion.execute(delete(Cuenta).where(Cuenta.numero_cuenta.not_in(CUENTAS_DE_LA_SEMILLA)))
    await conexion.execute(
        delete(Cliente).where(Cliente.rfc.not_in([cliente.rfc for cliente in CLIENTES]))
    )


async def restaurar_saldos_iniciales(conexion: AsyncConnection) -> None:
    for numero, cuenta in CUENTAS_DE_LA_SEMILLA.items():
        await conexion.execute(
            update(Cuenta).where(Cuenta.numero_cuenta == numero).values(saldo=cuenta.saldo)
        )


async def reiniciar_folios(conexion: AsyncConnection) -> None:
    secuencias = await conexion.scalars(
        text(
            "SELECT sequencename FROM pg_sequences "
            "WHERE schemaname = current_schema() AND sequencename LIKE 'folio_operacion%'"
        )
    )
    for secuencia in secuencias.all():
        await conexion.execute(text(f'ALTER SEQUENCE "{secuencia}" RESTART'))


async def listar_cuentas(conexion: AsyncConnection) -> list[tuple[str, str, Decimal]]:
    filas = await conexion.execute(
        select(Cuenta.numero_cuenta, Cliente.nombre, Cuenta.saldo)
        .join(Cliente, Cliente.id_cliente == Cuenta.id_cliente)
        .order_by(Cuenta.numero_cuenta)
    )
    return [tuple(fila) for fila in filas]


async def reiniciar(motor: AsyncEngine) -> ResumenReinicio:
    async with motor.begin() as conexion:
        borradas = await borrar_historial(conexion)
        # La semilla va primero: reasigna a sus clientes las cuentas que estén con otro titular.
        await aplicar_semilla(conexion)
        await borrar_lo_que_no_es_de_la_semilla(conexion)
        await restaurar_saldos_iniciales(conexion)
        await reiniciar_folios(conexion)
        return ResumenReinicio(borradas, await listar_cuentas(conexion))


def confirmado(argumentos: list[str]) -> bool:
    lector = argparse.ArgumentParser(prog="python -m app.reinicio", description=__doc__)
    lector.add_argument(
        "--confirmar",
        action="store_true",
        help="borra el historial y los datos que no son de la semilla; sin esto no hace nada",
    )
    return lector.parse_args(argumentos).confirmar


def imprimir(resumen: ResumenReinicio) -> None:
    print(f"Transacciones borradas: {resumen.transacciones_borradas}")
    print(f"Cuentas: {len(resumen.cuentas)}")
    for numero, titular, saldo in resumen.cuentas:
        print(f"  {numero}  {saldo:>12,.2f}  {titular}")


async def main() -> None:
    configuracion = obtener_configuracion()
    motor = crear_motor(
        configuracion.url_de_propietario(),
        configuracion.timeout_bloqueo_ms,
        configuracion.timeout_consulta_ms,
    )
    try:
        imprimir(await reiniciar(motor))
    finally:
        await motor.dispose()


if __name__ == "__main__":
    if not confirmado(sys.argv[1:]):
        sys.exit("No se hizo nada: agrega --confirmar para reiniciar la base.")
    asyncio.run(main())
