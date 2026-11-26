from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import (
    CHAR,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKeyConstraint,
    Identity,
    Numeric,
    PrimaryKeyConstraint,
    Sequence,
    String,
    TypeDecorator,
    UniqueConstraint,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from app.dominio import (
    EstatusCuenta,
    SistemaSolicitante,
    TipoCliente,
    TipoMovimiento,
    TipoOperacion,
)

Importe = Numeric(12, 2)


class CharSinRelleno(TypeDecorator[str]):
    """CHAR que se lee sin los espacios con que Postgres rellena hasta el largo fijo."""

    impl = CHAR
    cache_ok = True

    def process_result_value(self, valor: str | None, dialect: object) -> str | None:
        return valor.rstrip(" ") if valor is not None else None


def valor_en(columna: str, valores: type[StrEnum]) -> str:
    return f"{columna} IN ({', '.join(f"'{valor}'" for valor in valores)})"


class Base(DeclarativeBase):
    pass


folio_operacion_seq = Sequence("folio_operacion_seq", maxvalue=999_999, metadata=Base.metadata)


class Cliente(Base):
    __tablename__ = "cliente"
    __table_args__ = (
        PrimaryKeyConstraint("id_cliente", name="pk_cliente"),
        UniqueConstraint("rfc", name="uk_cliente_rfc"),
        CheckConstraint(valor_en("tipo_cliente", TipoCliente), name="ck_cliente_tipo"),
    )

    id_cliente: Mapped[int] = mapped_column(Identity(always=False))
    nombre: Mapped[str] = mapped_column(String(120))
    tipo_cliente: Mapped[str] = mapped_column(String(9))
    rfc: Mapped[str] = mapped_column(String(13))
    correo: Mapped[str] = mapped_column(String(100))


class Cuenta(Base):
    __tablename__ = "cuenta"
    __table_args__ = (
        PrimaryKeyConstraint("numero_cuenta", name="pk_cuenta"),
        ForeignKeyConstraint(["id_cliente"], ["cliente.id_cliente"], name="fk_cuenta_cliente"),
        CheckConstraint("saldo >= 0", name="ck_cuenta_saldo"),
        CheckConstraint(valor_en("estatus", EstatusCuenta), name="ck_cuenta_estatus"),
    )

    numero_cuenta: Mapped[str] = mapped_column(CHAR(10))
    id_cliente: Mapped[int]
    saldo: Mapped[Decimal] = mapped_column(Importe, server_default="0")
    estatus: Mapped[str] = mapped_column(String(8), server_default=EstatusCuenta.ACTIVA)
    fecha_apertura: Mapped[date] = mapped_column(Date)


class CatalogoRechazo(Base):
    __tablename__ = "codigo_rechazo"
    __table_args__ = (PrimaryKeyConstraint("codigo", name="pk_codigorechazo"),)

    codigo: Mapped[str] = mapped_column(CHAR(3))
    motivo: Mapped[str] = mapped_column(String(100))


class Transaccion(Base):
    __tablename__ = "transaccion"
    __table_args__ = (
        PrimaryKeyConstraint("folio_operacion", name="pk_transaccion"),
        UniqueConstraint("folio_solicitud", name="uk_transaccion_foliosolicitud"),
        ForeignKeyConstraint(
            ["codigo_rechazo"], ["codigo_rechazo.codigo"], name="fk_transaccion_codigorechazo"
        ),
        CheckConstraint(
            valor_en("sistema_solicitante", SistemaSolicitante), name="ck_transaccion_sistema"
        ),
        CheckConstraint(valor_en("tipo_operacion", TipoOperacion), name="ck_transaccion_tipo"),
        CheckConstraint(
            "(estatus = 'APROBADA' AND codigo_rechazo IS NULL) OR "
            "(estatus = 'RECHAZADA' AND codigo_rechazo IS NOT NULL)",
            name="ck_transaccion_estatus",
        ),
    )

    folio_operacion: Mapped[str] = mapped_column(CHAR(14))
    folio_solicitud: Mapped[str | None] = mapped_column(String(20))
    sistema_solicitante: Mapped[str | None] = mapped_column(CHAR(3))
    tipo_operacion: Mapped[str] = mapped_column(String(13))
    cuenta_origen: Mapped[str | None] = mapped_column(CharSinRelleno(10))
    cuenta_destino: Mapped[str | None] = mapped_column(CharSinRelleno(10))
    importe: Mapped[Decimal | None] = mapped_column(Importe)
    concepto: Mapped[str | None] = mapped_column(String(100))
    estatus: Mapped[str] = mapped_column(String(9))
    codigo_rechazo: Mapped[str | None] = mapped_column(CHAR(3))
    fecha_hora: Mapped[datetime] = mapped_column(DateTime)
    fecha_hora_solicitud: Mapped[datetime | None] = mapped_column(DateTime)


class Movimiento(Base):
    __tablename__ = "movimiento"
    __table_args__ = (
        PrimaryKeyConstraint("folio_operacion", "tipo_movimiento", name="pk_movimiento"),
        ForeignKeyConstraint(
            ["folio_operacion"], ["transaccion.folio_operacion"], name="fk_movimiento_transaccion"
        ),
        ForeignKeyConstraint(
            ["numero_cuenta"], ["cuenta.numero_cuenta"], name="fk_movimiento_cuenta"
        ),
        CheckConstraint(valor_en("tipo_movimiento", TipoMovimiento), name="ck_movimiento_tipo"),
        CheckConstraint("importe > 0", name="ck_movimiento_importe"),
        CheckConstraint("saldo_resultante >= 0", name="ck_movimiento_saldo"),
    )

    folio_operacion: Mapped[str] = mapped_column(CHAR(14))
    tipo_movimiento: Mapped[str] = mapped_column(String(8))
    numero_cuenta: Mapped[str] = mapped_column(CHAR(10))
    importe: Mapped[Decimal] = mapped_column(Importe)
    saldo_resultante: Mapped[Decimal] = mapped_column(Importe)
