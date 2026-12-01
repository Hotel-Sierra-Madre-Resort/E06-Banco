"""banco_app solo puede actualizar el saldo de una cuenta

Revision ID: 0004
Revises: 0003
Create Date: 2026-11-26 21:00:00.000000

"""

from collections.abc import Sequence

from alembic import op

revision: str = "0004"
down_revision: str | Sequence[str] | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # El permiso por columna basta también para el SELECT ... FOR UPDATE del bloqueo.
    op.execute("REVOKE UPDATE ON cuenta FROM banco_app")
    op.execute("GRANT UPDATE (saldo) ON cuenta TO banco_app")


def downgrade() -> None:
    op.execute("REVOKE UPDATE (saldo) ON cuenta FROM banco_app")
    op.execute("GRANT UPDATE ON cuenta TO banco_app")
