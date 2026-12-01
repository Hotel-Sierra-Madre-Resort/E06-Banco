"""rol de la app con permisos mínimos

Revision ID: 0003
Revises: 0002
Create Date: 2026-11-26 13:00:00.000000

"""

from collections.abc import Sequence

from alembic import op

revision: str = "0003"
down_revision: str | Sequence[str] | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ROL = "banco_app"
PERMISOS = {
    "cliente": "SELECT",
    "cuenta": "SELECT, UPDATE",
    "transaccion": "SELECT, INSERT",
    "movimiento": "INSERT",
}
SECUENCIAS_DE_FOLIOS = [f"folio_operacion_{anio}_seq" for anio in range(2026, 2031)]


def upgrade() -> None:
    # Los roles son de todo el servidor: puede existir por otra base o por el script de arranque.
    op.execute(
        f"DO $$ BEGIN "
        f"IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '{ROL}') "
        f"THEN CREATE ROLE {ROL} NOLOGIN; END IF; END $$"
    )
    op.execute(f"GRANT USAGE ON SCHEMA public TO {ROL}")
    for tabla, permisos in PERMISOS.items():
        op.execute(f"GRANT {permisos} ON {tabla} TO {ROL}")
    op.execute(f"GRANT USAGE ON SEQUENCE {', '.join(SECUENCIAS_DE_FOLIOS)} TO {ROL}")


def downgrade() -> None:
    op.execute(f"REVOKE ALL ON SEQUENCE {', '.join(SECUENCIAS_DE_FOLIOS)} FROM {ROL}")
    for tabla in PERMISOS:
        op.execute(f"REVOKE ALL ON {tabla} FROM {ROL}")
    op.execute(f"REVOKE USAGE ON SCHEMA public FROM {ROL}")
