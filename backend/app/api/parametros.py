from typing import Annotated

from fastapi import Query

TextoBusqueda = Annotated[str | None, Query(max_length=120, pattern=r"^[^\x00]*$")]
Limite = Annotated[int, Query(ge=1, le=500)]
Desplazamiento = Annotated[int, Query(ge=0, le=1_000_000)]
