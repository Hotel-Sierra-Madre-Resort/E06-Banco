from collections.abc import Iterable
from decimal import Decimal

from sqlalchemy import ColumnElement, select, update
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

    async def cargar(self, numero_cuenta: str, importe: Decimal) -> Decimal:
        """Resta el importe del saldo y devuelve el saldo resultante."""
        return await self._actualizar_saldo(numero_cuenta, Cuenta.saldo - importe)

    async def abonar(self, numero_cuenta: str, importe: Decimal) -> Decimal:
        """Suma el importe al saldo y devuelve el saldo resultante."""
        return await self._actualizar_saldo(numero_cuenta, Cuenta.saldo + importe)

    async def _actualizar_saldo(
        self, numero_cuenta: str, nuevo_saldo: ColumnElement[Decimal]
    ) -> Decimal:
        return await self.sesion.scalar(
            update(Cuenta)
            .where(Cuenta.numero_cuenta == numero_cuenta)
            .values(saldo=nuevo_saldo)
            .returning(Cuenta.saldo)
        )
