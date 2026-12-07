"""Dependencias que comparten los routers que registran transacciones."""

from typing import Annotated

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.bd import obtener_sesion
from app.repositorios.cuentas import RepositorioCuentas
from app.repositorios.transacciones import RepositorioTransacciones
from app.servicios.procesador import ProcesadorTransacciones


def obtener_procesador(
    sesion: Annotated[AsyncSession, Depends(obtener_sesion)],
) -> ProcesadorTransacciones:
    return ProcesadorTransacciones(
        sesion, RepositorioCuentas(sesion), RepositorioTransacciones(sesion)
    )
