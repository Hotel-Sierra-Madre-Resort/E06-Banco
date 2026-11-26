"""Punto de entrada: `uvicorn --factory app.main:crear_app`."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.configuracion import Configuracion, obtener_configuracion

TITULO = "API de Transacciones Bancarias (E6 · BCO)"
DESCRIPCION = (
    "Microservicio Banco del Hotel Resort Sierra Madre. Procesa las interfaces de conexión "
    "SolTransf (8) → EdoTransf (9) del proceso PR06B."
)


def crear_app(configuracion: Configuracion | None = None) -> FastAPI:
    configuracion = configuracion or obtener_configuracion()

    app = FastAPI(title=TITULO, version="1.0.0", description=DESCRIPCION)
    app.state.configuracion = configuracion

    if configuracion.origenes_cors:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=configuracion.origenes_cors,
            allow_methods=["GET", "POST"],
            allow_headers=["Content-Type"],
        )

    return app
