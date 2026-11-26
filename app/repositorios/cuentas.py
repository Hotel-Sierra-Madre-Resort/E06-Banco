from collections.abc import Iterable
from decimal import Decimal

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.dominio import CuentaConsultada, EstatusCuenta
from app.modelos import Cliente, Cuenta


class RepositorioCuentas:
    def __init__(self, sesion: AsyncSession) -> None:
        self.sesion = sesion

    async def bloquear(self, numeros: Iterable[str]) -> dict[str, CuentaConsultada]:
        """Bloquea las cuentas hasta el fin de la transacción; las que no existen no aparecen."""
        # Bloquear siempre en orden de número evita deadlocks entre transferencias cruzadas.
        consulta = (
            select(Cuenta.numero_cuenta, Cuenta.estatus, Cuenta.saldo, Cliente.nombre)
            .join(Cliente, Cliente.id_cliente == Cuenta.id_cliente)
            .where(Cuenta.numero_cuenta.in_(sorted(set(numeros))))
            .order_by(Cuenta.numero_cuenta)
            .with_for_update(of=Cuenta)
        )
        filas = await self.sesion.execute(consulta)
        return {
            fila.numero_cuenta: CuentaConsultada(
                numero_cuenta=fila.numero_cuenta,
                estatus=EstatusCuenta(fila.estatus),
                saldo=fila.saldo,
                titular=fila.nombre,
            )
            for fila in filas
        }

    async def cambiar_saldo(self, numero_cuenta: str, diferencia: Decimal) -> Decimal:
        """Suma la diferencia (negativa en un cargo) y devuelve el saldo resultante."""
        return await self.sesion.scalar(
            update(Cuenta)
            .where(Cuenta.numero_cuenta == numero_cuenta)
            .values(saldo=Cuenta.saldo + diferencia)
            .returning(Cuenta.saldo)
        )
