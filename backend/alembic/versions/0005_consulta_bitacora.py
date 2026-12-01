"""permisos de lectura para bitacora e indice ordenado en transaccion

Revision ID: 0005
Revises: 0004
Create Date: 2026-11-30 20:51:00.000000

"""

from collections.abc import Sequence

from alembic import op

revision: str = "0005"
down_revision: str | Sequence[str] | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index(
        "ix_transaccion_fecha_hora",
        "transaccion",
        ["fecha_hora", "folio_operacion"],
    )
    op.execute("GRANT SELECT ON movimiento, codigo_rechazo TO banco_app")


def downgrade() -> None:
    op.execute("REVOKE SELECT ON movimiento, codigo_rechazo FROM banco_app")
    op.drop_index("ix_transaccion_fecha_hora", table_name="transaccion")
