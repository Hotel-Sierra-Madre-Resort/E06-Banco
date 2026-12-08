from dataclasses import dataclass
from decimal import Decimal
from enum import StrEnum
from zoneinfo import ZoneInfo

ZONA_HORARIA = ZoneInfo("America/Hermosillo")
CERO = Decimal("0.00")
DOS_DECIMALES = Decimal("0.01")

PATRON_FOLIO_OPERACION = r"^OP-[0-9]{4}-[0-9]{6}$"


def formatear_folio_operacion(anio: int, consecutivo: int) -> str:
    return f"OP-{anio}-{consecutivo:06d}"


def folio_del_banco(folio_operacion: str) -> str:
    """OP-2026-000123 → BCO-2026-000123: el ajuste reutiliza el número de su folio de operación."""
    return f"BCO-{folio_operacion.removeprefix('OP-')}"


def secuencia_de_folios(anio: int) -> str:
    return f"folio_operacion_{anio}_seq"


class SistemaSolicitante(StrEnum):
    RES = "RES"
    VST = "VST"
    VGS = "VGS"
    SRE = "SRE"
    SPA = "SPA"
    GEE = "GEE"
    GJA = "GJA"
    CIO = "CIO"


class OrigenTransaccion(StrEnum):
    """Quién originó una transacción: uno de los 8 sistemas por la API, o el Banco (BCO)."""

    RES = "RES"
    VST = "VST"
    VGS = "VGS"
    SRE = "SRE"
    SPA = "SPA"
    GEE = "GEE"
    GJA = "GJA"
    CIO = "CIO"
    BCO = "BCO"


class TipoOperacion(StrEnum):
    DEPOSITO = "DEPOSITO"
    RETIRO = "RETIRO"
    TRANSFERENCIA = "TRANSFERENCIA"


class TipoMovimiento(StrEnum):
    RETIRO = "RETIRO"
    DEPOSITO = "DEPOSITO"


class Estatus(StrEnum):
    APROBADA = "APROBADA"
    RECHAZADA = "RECHAZADA"


class CodigoRechazo(StrEnum):
    R01 = "R01"
    R02 = "R02"
    R03 = "R03"
    R04 = "R04"
    R05 = "R05"
    R06 = "R06"


class TipoCliente(StrEnum):
    GENERAL = "GENERAL"
    COMERCIAL = "COMERCIAL"


class EstatusCuenta(StrEnum):
    ACTIVA = "ACTIVA"
    INACTIVA = "INACTIVA"


@dataclass(frozen=True)
class CuentaConsultada:
    numero_cuenta: str
    estatus: EstatusCuenta
    saldo: Decimal
    titular: str
