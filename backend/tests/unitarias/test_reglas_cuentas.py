from decimal import Decimal

import pytest

from app.dominio import (
    CodigoRechazo,
    CuentaConsultada,
    EstatusCuenta,
    TipoMovimiento,
    TipoOperacion,
)
from app.servicios.reglas import (
    deducir_tipo_operacion,
    evaluar_cuentas,
    movimientos_de,
    normalizar_titular,
)

TITULAR = "Mariana Salcido Ruiz"
TODOS_LOS_TIPOS = list(TipoOperacion)


def cuenta(
    numero: str = "3514126802",
    saldo: str = "1000.00",
    estatus: EstatusCuenta = EstatusCuenta.ACTIVA,
    titular: str = TITULAR,
) -> CuentaConsultada:
    return CuentaConsultada(
        numero_cuenta=numero, estatus=estatus, saldo=Decimal(saldo), titular=titular
    )


ORIGEN = cuenta()
DESTINO = cuenta(numero="8103021410", titular="Hotel Resort Sierra Madre")
INACTIVA = EstatusCuenta.INACTIVA


def evaluar(
    tipo: TipoOperacion,
    origen: CuentaConsultada | None = ORIGEN,
    destino: CuentaConsultada | None = DESTINO,
    titular: str = TITULAR,
    importe: str = "100.00",
) -> CodigoRechazo | None:
    return evaluar_cuentas(tipo, origen, destino, titular, Decimal(importe))


# --- tipo de operación ---


@pytest.mark.parametrize(
    ("origen", "destino", "tipo"),
    [
        ("3514126802", "8103021410", TipoOperacion.TRANSFERENCIA),
        ("3514126802", "3514126802", TipoOperacion.DEPOSITO),
        ("3514126802", None, TipoOperacion.RETIRO),
        ("3514126802", "", TipoOperacion.RETIRO),
        (None, None, TipoOperacion.RETIRO),
        (None, "8103021410", TipoOperacion.TRANSFERENCIA),
        ("3514126802", 8103021410, TipoOperacion.TRANSFERENCIA),
    ],
)
def test_deduce_el_tipo_por_la_cuenta_destino(origen, destino, tipo):
    assert deducir_tipo_operacion(origen, destino) is tipo


# --- titular ---


@pytest.mark.parametrize(
    "capturado",
    [
        "Mariana Salcido Ruiz",
        "mariana  salcido ruíz",
        "  MARIANA SALCIDO RUIZ  ",
        "Mariana\tSalcido\nRuiz",
        "MARÍANA SALCIDO RUÍZ",
    ],
)
def test_titulares_equivalentes_normalizan_igual(capturado):
    assert normalizar_titular(capturado) == normalizar_titular("Mariana Salcido Ruiz")


@pytest.mark.parametrize(
    "capturado", ["Mariana Salcido", "Mariana Salcido Ruiz Arce", "M. Salcido Ruiz"]
)
def test_titulares_distintos_no_normalizan_igual(capturado):
    assert normalizar_titular(capturado) != normalizar_titular("Mariana Salcido Ruiz")


def test_la_enie_se_compara_sin_tilde():
    assert normalizar_titular("Peña Muñoz") == normalizar_titular("Pena Munoz")


# --- aprobación ---


@pytest.mark.parametrize("tipo", TODOS_LOS_TIPOS)
def test_cuentas_validas_no_tienen_rechazo(tipo):
    assert evaluar(tipo) is None


@pytest.mark.parametrize("tipo", [TipoOperacion.TRANSFERENCIA, TipoOperacion.RETIRO])
def test_saldo_igual_al_importe_alcanza(tipo):
    assert evaluar(tipo, origen=cuenta(saldo="100.00"), importe="100.00") is None


# --- R01 ---


@pytest.mark.parametrize("tipo", TODOS_LOS_TIPOS)
def test_cuenta_origen_inexistente_es_r01(tipo):
    assert evaluar(tipo, origen=None) is CodigoRechazo.R01


@pytest.mark.parametrize("tipo", TODOS_LOS_TIPOS)
def test_cuenta_origen_inactiva_es_r01(tipo):
    assert evaluar(tipo, origen=cuenta(estatus=INACTIVA)) is CodigoRechazo.R01


# --- R04 ---


@pytest.mark.parametrize("tipo", TODOS_LOS_TIPOS)
def test_titular_distinto_es_r04(tipo):
    assert evaluar(tipo, titular="Luis Fernando Arce Molina") is CodigoRechazo.R04


# --- R02 ---


def test_cuenta_destino_inexistente_en_transferencia_es_r02():
    assert evaluar(TipoOperacion.TRANSFERENCIA, destino=None) is CodigoRechazo.R02


def test_cuenta_destino_inactiva_en_transferencia_es_r02():
    destino_inactivo = cuenta(numero="8103021410", estatus=INACTIVA)

    assert evaluar(TipoOperacion.TRANSFERENCIA, destino=destino_inactivo) is CodigoRechazo.R02


@pytest.mark.parametrize("tipo", [TipoOperacion.DEPOSITO, TipoOperacion.RETIRO])
def test_r02_no_aplica_fuera_de_transferencias(tipo):
    assert evaluar(tipo, destino=None) is None


# --- R03 ---


@pytest.mark.parametrize("tipo", [TipoOperacion.TRANSFERENCIA, TipoOperacion.RETIRO])
def test_saldo_menor_al_importe_es_r03(tipo):
    assert evaluar(tipo, origen=cuenta(saldo="99.99"), importe="100.00") is CodigoRechazo.R03


def test_r03_no_aplica_a_depositos():
    assert evaluar(TipoOperacion.DEPOSITO, origen=cuenta(saldo="0.00")) is None


# --- orden de los rechazos ---


def test_r01_gana_a_todos_los_demas():
    origen = cuenta(estatus=INACTIVA, saldo="0.00")

    rechazo = evaluar(TipoOperacion.TRANSFERENCIA, origen=origen, destino=None, titular="Otro")

    assert rechazo is CodigoRechazo.R01


def test_r04_gana_a_r02_y_r03():
    origen = cuenta(saldo="0.00")

    rechazo = evaluar(TipoOperacion.TRANSFERENCIA, origen=origen, destino=None, titular="Otro")

    assert rechazo is CodigoRechazo.R04


def test_r02_gana_a_r03():
    rechazo = evaluar(TipoOperacion.TRANSFERENCIA, origen=cuenta(saldo="0.00"), destino=None)

    assert rechazo is CodigoRechazo.R02


# --- movimientos por tipo de operación ---


def test_transferencia_es_un_retiro_en_origen_y_un_deposito_en_destino():
    assert movimientos_de(TipoOperacion.TRANSFERENCIA, "3514126802", "8103021410") == [
        (TipoMovimiento.RETIRO, "3514126802"),
        (TipoMovimiento.DEPOSITO, "8103021410"),
    ]


def test_deposito_es_un_deposito_en_la_cuenta_origen():
    assert movimientos_de(TipoOperacion.DEPOSITO, "3514126802", "3514126802") == [
        (TipoMovimiento.DEPOSITO, "3514126802")
    ]


def test_retiro_es_un_retiro_en_la_cuenta_origen():
    assert movimientos_de(TipoOperacion.RETIRO, "3514126802", None) == [
        (TipoMovimiento.RETIRO, "3514126802")
    ]
