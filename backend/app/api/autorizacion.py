"""Clave única de la ventanilla del Banco, enviada como `Authorization: Bearer <clave>`."""

import hashlib
import logging
import secrets
from typing import Annotated

from fastapi import Depends, FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.api.cabeceras import SIN_CACHE
from app.esquemas import Error

NO_AUTORIZADO = Error(
    error="NO_AUTORIZADO", mensaje="Se requiere la clave de la ventanilla del Banco."
)
VENTANILLA_DESHABILITADA = Error(
    error="VENTANILLA_DESHABILITADA",
    mensaje="La ventanilla del Banco no está habilitada en este servidor.",
)

logger = logging.getLogger(__name__)
esquema_bearer = HTTPBearer(auto_error=False, description="Clave de la ventanilla del Banco")


class RechazoDeVentanilla(Exception):
    def __init__(self, estado: int, error: Error, cabeceras: dict[str, str]) -> None:
        self.estado = estado
        self.error = error
        self.cabeceras = cabeceras


def huella(clave: str) -> bytes:
    # Comparar huellas de igual largo no revela, por el tiempo de respuesta, el largo de la clave.
    return hashlib.sha256(clave.encode()).digest()


async def exigir_clave_ventanilla(
    request: Request,
    credenciales: Annotated[HTTPAuthorizationCredentials | None, Depends(esquema_bearer)],
) -> None:
    clave = request.app.state.clave_ventanilla
    if clave is None:
        raise RechazoDeVentanilla(503, VENTANILLA_DESHABILITADA, SIN_CACHE)
    recibida = credenciales.credentials if credenciales is not None else ""
    if not secrets.compare_digest(huella(recibida), huella(clave.get_secret_value())):
        cliente_ip = request.client.host if request.client else "desconocida"
        logger.warning("Intento no autorizado en la ventanilla del Banco desde %s", cliente_ip)
        raise RechazoDeVentanilla(401, NO_AUTORIZADO, SIN_CACHE | {"WWW-Authenticate": "Bearer"})


async def responder_rechazo(_: Request, rechazo: RechazoDeVentanilla) -> JSONResponse:
    return JSONResponse(
        rechazo.error.model_dump(), status_code=rechazo.estado, headers=rechazo.cabeceras
    )


def registrar_rechazos_de_ventanilla(app: FastAPI) -> None:
    app.add_exception_handler(RechazoDeVentanilla, responder_rechazo)
