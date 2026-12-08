"""Configuración del servicio"""

import ipaddress
from functools import lru_cache
from typing import Annotated

from pydantic import Field, HttpUrl, PositiveInt, SecretStr, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Configuracion(BaseSettings):
    model_config = SettingsConfigDict(env_file=("../.env", ".env"), extra="ignore")

    url_bd: SecretStr
    url_bd_propietario: SecretStr | None = None
    origenes_cors: Annotated[list[str], NoDecode] = []
    timeout_bloqueo_ms: PositiveInt = 5000
    timeout_consulta_ms: PositiveInt = 10000
    url_notificacion_gee: HttpUrl | None = None
    timeout_notificacion_gee_s: Annotated[float, Field(gt=0, le=60.0, allow_inf_nan=False)] = 10.0
    clave_ventanilla: SecretStr | None = None

    @field_validator("url_notificacion_gee", "clave_ventanilla", mode="before")
    @classmethod
    def normalizar_vacia(cls, valor: object) -> object:
        if isinstance(valor, str) and not valor.strip():
            return None
        return valor

    @field_validator("url_notificacion_gee")
    @classmethod
    def exigir_https_publico(cls, valor: HttpUrl | None) -> HttpUrl | None:
        if valor is None:
            return None
        if valor.scheme != "https":
            raise ValueError("URL_NOTIFICACION_GEE debe usar https://")
        if valor.username is not None or valor.password is not None:
            raise ValueError("URL_NOTIFICACION_GEE no debe incluir credenciales en la URL")
        host = (valor.host or "").strip("[]").rstrip(".").lower()
        if host == "localhost" or host.endswith(".localhost"):
            raise ValueError("URL_NOTIFICACION_GEE no puede apuntar a localhost")
        try:
            ip = ipaddress.ip_address(host)
        except ValueError:
            return valor
        if not ip.is_global:
            raise ValueError("URL_NOTIFICACION_GEE no puede apuntar a una IP no pública")
        return valor

    @field_validator("clave_ventanilla")
    @classmethod
    def exigir_clave_larga(cls, valor: SecretStr | None) -> SecretStr | None:
        if valor is None:
            return None
        secreto = valor.get_secret_value()
        if secreto != secreto.strip():
            raise ValueError("CLAVE_VENTANILLA no debe tener espacios al inicio ni al final")
        if len(secreto) < 32:
            raise ValueError("CLAVE_VENTANILLA debe tener al menos 32 caracteres")
        return valor

    @field_validator("url_bd", "url_bd_propietario")
    @classmethod
    def exigir_driver_asyncpg(cls, valor: SecretStr | None) -> SecretStr | None:
        if valor is not None and not valor.get_secret_value().startswith("postgresql+asyncpg://"):
            raise ValueError("La URL de la BD debe usar el driver async: postgresql+asyncpg://...")
        return valor

    def url_de_propietario(self) -> SecretStr:
        """URL del rol dueño del esquema, que solo usan las migraciones y la semilla."""
        if self.url_bd_propietario is None:
            raise ValueError("Falta URL_BD_PROPIETARIO: las migraciones y la semilla la necesitan.")
        return self.url_bd_propietario

    @field_validator("origenes_cors", mode="before")
    @classmethod
    def separar_por_comas(cls, valor: object) -> object:
        if isinstance(valor, str):
            return [origen.strip() for origen in valor.split(",") if origen.strip()]
        return valor


@lru_cache
def obtener_configuracion() -> Configuracion:
    return Configuracion()
