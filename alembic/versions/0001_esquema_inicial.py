"""esquema inicial

Revision ID: 0001
Revises:
Create Date: 2026-11-25 19:03:33.187662

"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.schema import CreateSequence, DropSequence

from alembic import op

revision: str = "0001"
down_revision: str | Sequence[str] | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

FOLIO_OPERACION_SEQ = sa.Sequence("folio_operacion_seq", maxvalue=999_999)

MOTIVOS_DE_RECHAZO = [
    ("R01", "Cuenta origen inexistente o inactiva"),
    (
        "R02",
        "Cuenta destino inexistente, inactiva o, en una transferencia, igual a la cuenta origen",
    ),
    ("R03", "Fondos insuficientes en la cuenta origen"),
    ("R04", "El titular no coincide con el registrado en la cuenta origen"),
    ("R05", "Error técnico al aplicar la operación; se revirtió sin afectar saldos"),
    ("R06", "Solicitud incompleta o con importe menor o igual a $0.00"),
]


def upgrade() -> None:
    op.create_table(
        "cliente",
        sa.Column("id_cliente", sa.Integer(), sa.Identity(always=False), nullable=False),
        sa.Column("nombre", sa.String(length=120), nullable=False),
        sa.Column("tipo_cliente", sa.String(length=9), nullable=False),
        sa.Column("rfc", sa.String(length=13), nullable=False),
        sa.Column("correo", sa.String(length=100), nullable=False),
        sa.CheckConstraint("tipo_cliente IN ('GENERAL', 'COMERCIAL')", name="ck_cliente_tipo"),
        sa.PrimaryKeyConstraint("id_cliente", name="pk_cliente"),
        sa.UniqueConstraint("rfc", name="uk_cliente_rfc"),
    )
    codigo_rechazo = op.create_table(
        "codigo_rechazo",
        sa.Column("codigo", sa.CHAR(length=3), nullable=False),
        sa.Column("motivo", sa.String(length=100), nullable=False),
        sa.PrimaryKeyConstraint("codigo", name="pk_codigorechazo"),
    )
    op.create_table(
        "cuenta",
        sa.Column("numero_cuenta", sa.CHAR(length=10), nullable=False),
        sa.Column("id_cliente", sa.Integer(), nullable=False),
        sa.Column("saldo", sa.Numeric(precision=12, scale=2), server_default="0", nullable=False),
        sa.Column("estatus", sa.String(length=8), server_default="ACTIVA", nullable=False),
        sa.Column("fecha_apertura", sa.Date(), nullable=False),
        sa.CheckConstraint("estatus IN ('ACTIVA', 'INACTIVA')", name="ck_cuenta_estatus"),
        sa.CheckConstraint("saldo >= 0", name="ck_cuenta_saldo"),
        sa.ForeignKeyConstraint(["id_cliente"], ["cliente.id_cliente"], name="fk_cuenta_cliente"),
        sa.PrimaryKeyConstraint("numero_cuenta", name="pk_cuenta"),
    )
    op.create_table(
        "transaccion",
        sa.Column("folio_operacion", sa.CHAR(length=14), nullable=False),
        sa.Column("folio_solicitud", sa.String(length=20), nullable=True),
        sa.Column("sistema_solicitante", sa.CHAR(length=3), nullable=True),
        sa.Column("tipo_operacion", sa.String(length=13), nullable=False),
        sa.Column("cuenta_origen", sa.CHAR(length=10), nullable=True),
        sa.Column("cuenta_destino", sa.CHAR(length=10), nullable=True),
        sa.Column("importe", sa.Numeric(precision=12, scale=2), nullable=True),
        sa.Column("concepto", sa.String(length=100), nullable=True),
        sa.Column("estatus", sa.String(length=9), nullable=False),
        sa.Column("codigo_rechazo", sa.CHAR(length=3), nullable=True),
        sa.Column("fecha_hora", sa.DateTime(), nullable=False),
        sa.Column("fecha_hora_solicitud", sa.DateTime(), nullable=True),
        sa.CheckConstraint(
            "(estatus = 'APROBADA' AND codigo_rechazo IS NULL) OR "
            "(estatus = 'RECHAZADA' AND codigo_rechazo IS NOT NULL)",
            name="ck_transaccion_estatus",
        ),
        sa.CheckConstraint(
            "sistema_solicitante IN ('RES', 'VST', 'VGS', 'SRE', 'SPA', 'GEE', 'GJA', 'CIO')",
            name="ck_transaccion_sistema",
        ),
        sa.CheckConstraint(
            "tipo_operacion IN ('DEPOSITO', 'RETIRO', 'TRANSFERENCIA')", name="ck_transaccion_tipo"
        ),
        sa.ForeignKeyConstraint(
            ["codigo_rechazo"], ["codigo_rechazo.codigo"], name="fk_transaccion_codigorechazo"
        ),
        sa.PrimaryKeyConstraint("folio_operacion", name="pk_transaccion"),
        sa.UniqueConstraint("folio_solicitud", name="uk_transaccion_foliosolicitud"),
    )
    op.create_table(
        "movimiento",
        sa.Column("folio_operacion", sa.CHAR(length=14), nullable=False),
        sa.Column("tipo_movimiento", sa.String(length=8), nullable=False),
        sa.Column("numero_cuenta", sa.CHAR(length=10), nullable=False),
        sa.Column("importe", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("saldo_resultante", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.CheckConstraint("tipo_movimiento IN ('RETIRO', 'DEPOSITO')", name="ck_movimiento_tipo"),
        sa.CheckConstraint("importe > 0", name="ck_movimiento_importe"),
        sa.CheckConstraint("saldo_resultante >= 0", name="ck_movimiento_saldo"),
        sa.ForeignKeyConstraint(
            ["folio_operacion"], ["transaccion.folio_operacion"], name="fk_movimiento_transaccion"
        ),
        sa.ForeignKeyConstraint(
            ["numero_cuenta"], ["cuenta.numero_cuenta"], name="fk_movimiento_cuenta"
        ),
        sa.PrimaryKeyConstraint("folio_operacion", "tipo_movimiento", name="pk_movimiento"),
    )
    op.execute(CreateSequence(FOLIO_OPERACION_SEQ))
    op.bulk_insert(codigo_rechazo, [{"codigo": c, "motivo": m} for c, m in MOTIVOS_DE_RECHAZO])


def downgrade() -> None:
    op.execute(DropSequence(FOLIO_OPERACION_SEQ))
    op.drop_table("movimiento")
    op.drop_table("transaccion")
    op.drop_table("cuenta")
    op.drop_table("codigo_rechazo")
    op.drop_table("cliente")
