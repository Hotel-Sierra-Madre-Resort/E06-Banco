"""folios de operación por año

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-26 12:00:00.000000

"""

from collections.abc import Sequence

from alembic import op

revision: str = "0002"
down_revision: str | Sequence[str] | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ANIOS = range(2026, 2031)
CONSECUTIVO = "substring(folio_operacion from 9)::int"


def continuar_despues_de(secuencia: str, filtro: str) -> str:
    # setval con el mayor consecutivo ya usado; sin filas no hay nada que continuar.
    return (
        f"SELECT setval('{secuencia}', max({CONSECUTIVO})) "
        f"FROM transaccion WHERE {filtro} HAVING count(*) > 0"
    )


def upgrade() -> None:
    for anio in ANIOS:
        secuencia = f"folio_operacion_{anio}_seq"
        op.execute(f"CREATE SEQUENCE {secuencia} MAXVALUE 999999")
        op.execute(continuar_despues_de(secuencia, f"folio_operacion LIKE 'OP-{anio}-%'"))
    op.execute("DROP SEQUENCE folio_operacion_seq")


def downgrade() -> None:
    op.execute("CREATE SEQUENCE folio_operacion_seq MAXVALUE 999999")
    op.execute(continuar_despues_de("folio_operacion_seq", "true"))
    for anio in ANIOS:
        op.execute(f"DROP SEQUENCE folio_operacion_{anio}_seq")
