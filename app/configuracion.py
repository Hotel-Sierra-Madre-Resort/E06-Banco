"""Configuración del servicio, leída solo de variables de entorno (o de un archivo `.env`)."""

from functools import lru_cache
from typing import Annotated, Literal

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Configuracion(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    url_bd: str
    """URL de SQLAlchemy con el driver async, p. ej. `postgresql+asyncpg://usuario:clave@postgres/banco`."""

    entorno: Literal["local", "produccion"] = "local"

    origenes_cors: Annotated[list[str], NoDecode] = []
    """Orígenes permitidos por CORS, separados por coma. Vacío = sin CORS."""

    @field_validator("url_bd")
    @classmethod
    def exigir_driver_asyncpg(cls, valor: str) -> str:
        if not valor.startswith("postgresql+asyncpg://"):
            raise ValueError("url_bd debe usar el driver async: postgresql+asyncpg://...")
        return valor

    @field_validator("origenes_cors", mode="before")
    @classmethod
    def separar_por_comas(cls, valor: object) -> object:
        if isinstance(valor, str):
            return [origen.strip() for origen in valor.split(",") if origen.strip()]
        return valor


@lru_cache
def obtener_configuracion() -> Configuracion:
    return Configuracion()
