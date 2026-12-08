"""Fallas inyectadas en los repositorios para provocar R05."""

from collections.abc import Awaitable, Callable
from decimal import Decimal
from typing import Annotated

import pytest
from fastapi import Depends
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencias import obtener_procesador
from app.bd import obtener_sesion
from app.repositorios.cuentas import RepositorioCuentas
from app.repositorios.transacciones import RepositorioTransacciones
from app.servicios.procesador import ProcesadorTransacciones

Falla = Callable[[AsyncSession], Awaitable[None]]


async def excepcion_de_python(sesion: AsyncSession) -> None:
    raise RuntimeError("fallo inyectado al abonar")


async def error_de_postgres(sesion: AsyncSession) -> None:
    await sesion.execute(text("SELECT 1 / 0"))


FALLAS = [
    pytest.param(excepcion_de_python, id="excepcion-de-python"),
    pytest.param(error_de_postgres, id="error-de-postgres"),
]


def inyectar_repositorios(
    app,
    cuentas: type[RepositorioCuentas] = RepositorioCuentas,
    transacciones: type[RepositorioTransacciones] = RepositorioTransacciones,
) -> None:
    def procesador(sesion: Annotated[AsyncSession, Depends(obtener_sesion)]):
        return ProcesadorTransacciones(sesion, cuentas(sesion), transacciones(sesion))

    app.dependency_overrides[obtener_procesador] = procesador


def inyectar_falla_al_abonar(app, falla: Falla) -> None:
    class CuentasQueFallanAlAbonar(RepositorioCuentas):
        async def abonar(self, numero_cuenta: str, importe: Decimal) -> Decimal:
            await falla(self.sesion)
            raise AssertionError("la falla inyectada debió interrumpir el abono")

    inyectar_repositorios(app, cuentas=CuentasQueFallanAlAbonar)
