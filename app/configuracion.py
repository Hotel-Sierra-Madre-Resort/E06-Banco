"""Configuración del servicio"""

from functools import lru_cache
from typing import Annotated

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Configuracion(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    url_bd: SecretStr
    origenes_cors: Annotated[list[str], NoDecode] = []

    @field_validator("url_bd")
    @classmethod
    def exigir_driver_asyncpg(cls, valor: SecretStr) -> SecretStr:
        if not valor.get_secret_value().startswith("postgresql+asyncpg://"):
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
