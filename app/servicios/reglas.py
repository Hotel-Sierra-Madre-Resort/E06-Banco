import re
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal

from app.dominio import ZONA_HORARIA, CodigoRechazo, SistemaSolicitante

PATRON_FOLIO = re.compile(rf"({'|'.join(SistemaSolicitante)})-[0-9]{{4}}-[0-9]{{6}}")
PATRON_CUENTA = re.compile(r"[0-9]{10}")
PATRON_FECHA_HORA = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9]{2}:[0-9]{2}")

CENTAVO = Decimal("0.01")
LIMITE_IMPORTE = Decimal("1E10")


@dataclass(frozen=True)
class SolicitudValidada:
    folio_solicitud: str | None
    sistema_solicitante: SistemaSolicitante | None
    fecha_hora_solicitud: datetime | None
    cuenta_origen: str | None
    cuenta_destino: str | None
    titular_origen: str | None
    importe: Decimal | None
    concepto: str | None
    campos_invalidos: frozenset[str]

    @property
    def rechazo(self) -> CodigoRechazo | None:
        return CodigoRechazo.R06 if self.campos_invalidos else None


def capturar_texto(valor: object, largo_maximo: int) -> str | None:
    return valor if isinstance(valor, str) and len(valor) <= largo_maximo else None


def capturar_sistema(valor: object) -> SistemaSolicitante | None:
    if isinstance(valor, str) and valor in SistemaSolicitante:
        return SistemaSolicitante(valor)
    return None


def capturar_fecha_hora(valor: object) -> datetime | None:
    if not isinstance(valor, str) or not PATRON_FECHA_HORA.match(valor):
        return None
    try:
        fecha_hora = datetime.fromisoformat(valor)
    except ValueError:
        return None
    if fecha_hora.tzinfo is not None:
        fecha_hora = fecha_hora.astimezone(ZONA_HORARIA)
    return fecha_hora.replace(tzinfo=None)


def capturar_importe(valor: object) -> Decimal | None:
    if isinstance(valor, bool) or not isinstance(valor, int | Decimal):
        return None
    importe = Decimal(valor)
    if not importe.is_finite() or abs(importe) >= LIMITE_IMPORTE:
        return None
    en_centavos = importe.quantize(CENTAVO)
    return en_centavos if en_centavos == importe else None


def es_cuenta(valor: str | None) -> bool:
    return valor is not None and PATRON_CUENTA.fullmatch(valor) is not None


def validar_solicitud(datos: Mapping[str, object]) -> SolicitudValidada:
    """Captura lo que cabe en cada columna y señala los campos que producen R06."""
    folio = capturar_texto(datos.get("folio_solicitud"), 20)
    sistema = capturar_sistema(datos.get("sistema_solicitante"))
    fecha_hora = capturar_fecha_hora(datos.get("fecha_hora"))
    origen = capturar_texto(datos.get("cuenta_origen"), 10)
    destino_ausente = datos.get("cuenta_destino") in (None, "")
    destino = capturar_texto(datos.get("cuenta_destino"), 10) or None
    titular = capturar_texto(datos.get("titular_origen"), 120)
    importe = capturar_importe(datos.get("importe"))
    concepto = capturar_texto(datos.get("concepto"), 100)

    invalidos = set()
    if not (folio and PATRON_FOLIO.fullmatch(folio) and folio[:3] == sistema):
        invalidos.add("folio_solicitud")
    if sistema is None:
        invalidos.add("sistema_solicitante")
    if fecha_hora is None:
        invalidos.add("fecha_hora")
    if not es_cuenta(origen):
        invalidos.add("cuenta_origen")
    if not destino_ausente and not es_cuenta(destino):
        invalidos.add("cuenta_destino")
    if not (titular and titular.strip()):
        invalidos.add("titular_origen")
    if importe is None or importe <= 0:
        invalidos.add("importe")
    if datos.get("concepto") is not None and concepto is None:
        invalidos.add("concepto")

    return SolicitudValidada(
        folio_solicitud=folio,
        sistema_solicitante=sistema,
        fecha_hora_solicitud=fecha_hora,
        cuenta_origen=origen,
        cuenta_destino=destino,
        titular_origen=titular,
        importe=importe,
        concepto=concepto,
        campos_invalidos=frozenset(invalidos),
    )
