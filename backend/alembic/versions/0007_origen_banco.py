"""el banco como origen de transacciones

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-06 22:30:00.000000

"""

from collections.abc import Sequence

from alembic import op

revision: str = "0007"
down_revision: str | Sequence[str] | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SISTEMAS = "'RES', 'VST', 'VGS', 'SRE', 'SPA', 'GEE', 'GJA', 'CIO'"


def cambiar_sistemas_admitidos(valores: str) -> None:
    op.drop_constraint("ck_transaccion_sistema", "transaccion", type_="check")
    op.create_check_constraint(
        "ck_transaccion_sistema", "transaccion", f"sistema_solicitante IN ({valores})"
    )


def upgrade() -> None:
    cambiar_sistemas_admitidos(f"{SISTEMAS}, 'BCO'")


def downgrade() -> None:
    # Falla a propósito si ya hay ajustes del Banco: revertir no debe borrarlos.
    cambiar_sistemas_admitidos(SISTEMAS)
