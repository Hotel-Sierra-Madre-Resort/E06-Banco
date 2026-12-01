"""Punto de entrada: `uvicorn --factory app.main:crear_app`."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import transacciones
from app.bd import crear_fabrica_sesiones, crear_motor
from app.configuracion import Configuracion, obtener_configuracion

TITULO = "API de Transacciones Bancarias (E6 · BCO)"
DESCRIPCION = (
    "Microservicio Banco del Hotel Resort Sierra Madre. Procesa las interfaces de conexión "
    "SolTransf (8) → EdoTransf (9)."
)


@asynccontextmanager
async def ciclo_de_vida(app: FastAPI) -> AsyncIterator[None]:
    yield
    await app.state.motor.dispose()


def crear_app(configuracion: Configuracion | None = None) -> FastAPI:
    configuracion = configuracion or obtener_configuracion()

    app = FastAPI(title=TITULO, version="1.0.0", description=DESCRIPCION, lifespan=ciclo_de_vida)
    app.state.motor = crear_motor(
        configuracion.url_bd, configuracion.timeout_bloqueo_ms, configuracion.timeout_consulta_ms
    )
    app.state.fabrica_sesiones = crear_fabrica_sesiones(app.state.motor)

    if configuracion.origenes_cors:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=configuracion.origenes_cors,
            allow_methods=["GET", "POST"],
            allow_headers=["Content-Type"],
        )

    app.include_router(transacciones.router)
    return app
