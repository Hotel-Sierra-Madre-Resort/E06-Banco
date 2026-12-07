"""cuentas por sistema e indice de movimientos

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-06 15:40:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0006"
down_revision: str | Sequence[str] | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("cuenta", sa.Column("sistema", sa.CHAR(length=3), nullable=True))
    op.add_column(
        "cuenta",
        sa.Column(
            "visible_en_consultas", sa.Boolean(), server_default=sa.text("true"), nullable=False
        ),
    )
    op.create_check_constraint(
        "ck_cuenta_sistema",
        "cuenta",
        "sistema IN ('RES', 'VST', 'VGS', 'SRE', 'SPA', 'GEE', 'GJA', 'CIO')",
    )
    op.create_index(
        "ix_movimiento_numero_cuenta",
        "movimiento",
        ["numero_cuenta", "folio_operacion"],
    )


def downgrade() -> None:
    op.drop_index("ix_movimiento_numero_cuenta", table_name="movimiento")
    op.drop_constraint("ck_cuenta_sistema", "cuenta", type_="check")
    op.drop_column("cuenta", "visible_en_consultas")
    op.drop_column("cuenta", "sistema")
