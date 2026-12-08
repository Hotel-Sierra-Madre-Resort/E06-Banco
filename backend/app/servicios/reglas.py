import re
import unicodedata
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from typing import TypeIs

from app.dominio import (
    ZONA_HORARIA,
    CodigoRechazo,
    CuentaConsultada,
    EstatusCuenta,
    OrigenTransaccion,
    SistemaSolicitante,
    TipoMovimiento,
    TipoOperacion,
)

PATRON_FOLIO = re.compile(rf"({'|'.join(SistemaSolicitante)})-[0-9]{{4}}-[0-9]{{6}}")
PATRON_CUENTA = re.compile(r"[0-9]{10}")
PATRON_FECHA_HORA = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9]{2}:[0-9]{2}")

CENTAVO = Decimal("0.01")
LIMITE_IMPORTE = Decimal("1E10")


@dataclass(frozen=True)
class SolicitudValidada:
    folio_solicitud: str | None
    sistema_solicitante: SistemaSolicitante | OrigenTransaccion | None
    tipo_operacion: TipoOperacion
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


def es_almacenable(texto: str) -> bool:
    # Postgres no admite NUL ni surrogates sueltos, aunque JSON sí los permite.
    if "\x00" in texto:
        return False
    try:
        texto.encode("utf-8")
    except UnicodeEncodeError:
        return False
    return True


def capturar_texto(valor: object, largo_maximo: int) -> str | None:
    if isinstance(valor, str) and len(valor) <= largo_maximo and es_almacenable(valor):
        return valor
    return None


def capturar_sistema(valor: object) -> SistemaSolicitante | None:
    if isinstance(valor, str) and valor in SistemaSolicitante:
        return SistemaSolicitante(valor)
    return None


def capturar_folio(valor: object, sistema: SistemaSolicitante | None) -> str | None:
    # Un folio inválido no se guarda: por el UNIQUE, bloquearía el folio legítimo de otro sistema.
    if isinstance(valor, str) and PATRON_FOLIO.fullmatch(valor) and valor[:3] == sistema:
        return valor
    return None


def capturar_fecha_hora(valor: object) -> datetime | None:
    if not isinstance(valor, str) or not PATRON_FECHA_HORA.match(valor):
        return None
    try:
        fecha_hora = datetime.fromisoformat(valor)
        if fecha_hora.tzinfo is not None:
            fecha_hora = fecha_hora.astimezone(ZONA_HORARIA)
    except ValueError, OverflowError:
        return None
    return fecha_hora.replace(tzinfo=None)


def capturar_importe(valor: object) -> Decimal | None:
    if isinstance(valor, bool) or not isinstance(valor, int | Decimal):
        return None
    importe = Decimal(valor)
    if not importe.is_finite() or abs(importe) >= LIMITE_IMPORTE:
        return None
    en_centavos = importe.quantize(CENTAVO)
    return en_centavos if en_centavos == importe else None


def capturar_cuenta(valor: object) -> str | None:
    if isinstance(valor, str) and PATRON_CUENTA.fullmatch(valor):
        return valor
    return None


def deducir_tipo_operacion(cuenta_origen: object, cuenta_destino: object) -> TipoOperacion:
    if cuenta_destino in (None, ""):
        return TipoOperacion.RETIRO
    if cuenta_destino == cuenta_origen:
        return TipoOperacion.DEPOSITO
    return TipoOperacion.TRANSFERENCIA


def validar_solicitud(datos: Mapping[str, object]) -> SolicitudValidada:
    """Captura lo que cabe en cada columna y señala los campos que producen R06."""
    sistema = capturar_sistema(datos.get("sistema_solicitante"))
    folio = capturar_folio(datos.get("folio_solicitud"), sistema)
    fecha_hora = capturar_fecha_hora(datos.get("fecha_hora"))
    origen = capturar_cuenta(datos.get("cuenta_origen"))
    tipo = deducir_tipo_operacion(datos.get("cuenta_origen"), datos.get("cuenta_destino"))
    destino = capturar_cuenta(datos.get("cuenta_destino"))
    titular = capturar_texto(datos.get("titular_origen"), 120)
    importe = capturar_importe(datos.get("importe"))
    concepto = capturar_texto(datos.get("concepto"), 100)

    invalidos = set()
    if folio is None:
        invalidos.add("folio_solicitud")
    if sistema is None:
        invalidos.add("sistema_solicitante")
    if fecha_hora is None:
        invalidos.add("fecha_hora")
    if origen is None:
        invalidos.add("cuenta_origen")
    if tipo != TipoOperacion.RETIRO and destino is None:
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
        tipo_operacion=tipo,
        fecha_hora_solicitud=fecha_hora,
        cuenta_origen=origen,
        cuenta_destino=destino,
        titular_origen=titular,
        importe=importe,
        concepto=concepto,
        campos_invalidos=frozenset(invalidos),
    )


def normalizar_titular(nombre: str) -> str:
    descompuesto = unicodedata.normalize("NFKD", nombre)
    sin_acentos = "".join(
        caracter for caracter in descompuesto if not unicodedata.combining(caracter)
    )
    return " ".join(sin_acentos.split()).casefold()


def esta_activa(cuenta: CuentaConsultada | None) -> TypeIs[CuentaConsultada]:
    return cuenta is not None and cuenta.estatus == EstatusCuenta.ACTIVA


def evaluar_cuentas(
    tipo: TipoOperacion,
    origen: CuentaConsultada | None,
    destino: CuentaConsultada | None,
    titular: str,
    importe: Decimal,
) -> CodigoRechazo | None:
    """Devuelve el primer rechazo en el orden R01, R04, R02, R03, o None si se aprueba."""
    if not esta_activa(origen):
        return CodigoRechazo.R01
    if normalizar_titular(titular) != normalizar_titular(origen.titular):
        return CodigoRechazo.R04
    if tipo == TipoOperacion.TRANSFERENCIA and not esta_activa(destino):
        return CodigoRechazo.R02
    if tipo != TipoOperacion.DEPOSITO and origen.saldo < importe:
        return CodigoRechazo.R03
    return None


def movimientos_de(
    tipo: TipoOperacion, cuenta_origen: str, cuenta_destino: str | None
) -> list[tuple[TipoMovimiento, str]]:
    match tipo:
        case TipoOperacion.TRANSFERENCIA if cuenta_destino is not None:
            return [
                (TipoMovimiento.RETIRO, cuenta_origen),
                (TipoMovimiento.DEPOSITO, cuenta_destino),
            ]
        case TipoOperacion.DEPOSITO:
            return [(TipoMovimiento.DEPOSITO, cuenta_origen)]
        case TipoOperacion.RETIRO:
            return [(TipoMovimiento.RETIRO, cuenta_origen)]
        case _:
            raise ValueError("Una transferencia necesita cuenta destino")
