from dataclasses import dataclass
from datetime import date

from fastapi.exceptions import RequestValidationError


@dataclass(frozen=True)
class RangoFechas:
    desde: date | None
    hasta: date | None


def validar_rango_fechas(desde: date | None = None, hasta: date | None = None) -> RangoFechas:
    if desde is not None and hasta is not None and desde > hasta:
        raise RequestValidationError(
            [
                {
                    "type": "value_error",
                    "loc": ("query", "desde"),
                    "msg": "La fecha 'desde' no puede ser posterior a 'hasta'.",
                    "input": str(desde),
                }
            ]
        )
    return RangoFechas(desde, hasta)
