from datetime import date, datetime, time, timedelta

from sqlalchemy import ColumnElement, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.dominio import ZONA_HORARIA


def escapar_like(texto: str) -> str:
    return texto.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def condiciones_rango_fecha(
    columna: ColumnElement[datetime], desde: date | None, hasta: date | None
) -> list[ColumnElement[bool]]:
    condiciones: list[ColumnElement[bool]] = []
    if desde is not None:
        condiciones.append(columna >= datetime.combine(desde, time.min))
    # Hasta date.max no hay día siguiente que sumar, y tampoco nada que excluir.
    if hasta is not None and hasta < date.max:
        condiciones.append(columna < datetime.combine(hasta + timedelta(days=1), time.min))
    return condiciones


def con_zona_hermosillo(fecha_hora: datetime | None) -> datetime | None:
    return fecha_hora.replace(tzinfo=ZONA_HORARIA) if fecha_hora is not None else None


async def iniciar_lectura_consistente(sesion: AsyncSession) -> None:
    # Fija un snapshot único para lecturas multi-consulta sin bloquear escrituras concurrentes.
    await sesion.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY"))
