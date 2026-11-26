import json
from datetime import datetime
from decimal import Decimal

import pytest

from app.dominio import CodigoRechazo, SistemaSolicitante, TipoOperacion
from app.servicios.reglas import validar_solicitud

OBLIGATORIOS = [
    "folio_solicitud",
    "sistema_solicitante",
    "fecha_hora",
    "cuenta_origen",
    "titular_origen",
    "importe",
]


def solicitud(**cambios: object) -> dict[str, object]:
    return {
        "folio_solicitud": "RES-2026-000001",
        "sistema_solicitante": "RES",
        "fecha_hora": "2026-11-15T09:04:12-07:00",
        "cuenta_origen": "3514126802",
        "cuenta_destino": "8103021410",
        "titular_origen": "Mariana Salcido Ruiz",
        "importe": Decimal("16650.00"),
        "concepto": "Pago reservación SMR-2026-00142",
        **cambios,
    }


def sin(campo: str) -> dict[str, object]:
    datos = solicitud()
    del datos[campo]
    return datos


def test_solicitud_valida_no_tiene_rechazo():
    validada = validar_solicitud(solicitud())

    assert validada.rechazo is None
    assert validada.campos_invalidos == frozenset()


def test_solicitud_valida_captura_todos_los_campos():
    validada = validar_solicitud(solicitud())

    assert validada.folio_solicitud == "RES-2026-000001"
    assert validada.sistema_solicitante is SistemaSolicitante.RES
    assert validada.fecha_hora_solicitud == datetime(2026, 11, 15, 9, 4, 12)
    assert validada.cuenta_origen == "3514126802"
    assert validada.cuenta_destino == "8103021410"
    assert validada.titular_origen == "Mariana Salcido Ruiz"
    assert validada.importe == Decimal("16650.00")
    assert validada.concepto == "Pago reservación SMR-2026-00142"


def test_acepta_el_ejemplo_del_openapi_leido_como_en_el_endpoint():
    cuerpo = """{"folio_solicitud": "RES-2026-000001", "sistema_solicitante": "RES",
        "fecha_hora": "2026-11-15T09:04:12-07:00", "cuenta_origen": "3514126802",
        "cuenta_destino": "8103021410", "titular_origen": "Mariana Salcido Ruiz",
        "importe": 16650.00, "concepto": "Pago reservación SMR-2026-00142"}"""

    validada = validar_solicitud(json.loads(cuerpo, parse_float=Decimal))

    assert validada.rechazo is None
    assert validada.importe == Decimal("16650.00")


@pytest.mark.parametrize("campo", OBLIGATORIOS)
def test_campo_obligatorio_ausente_es_r06(campo):
    validada = validar_solicitud(sin(campo))

    assert validada.rechazo is CodigoRechazo.R06
    assert campo in validada.campos_invalidos


@pytest.mark.parametrize("campo", OBLIGATORIOS)
def test_campo_obligatorio_nulo_es_r06(campo):
    validada = validar_solicitud(solicitud(**{campo: None}))

    assert validada.rechazo is CodigoRechazo.R06
    assert campo in validada.campos_invalidos


def test_un_campo_invalido_no_impide_capturar_los_demas():
    validada = validar_solicitud(solicitud(importe=Decimal("0")))

    assert validada.campos_invalidos == {"importe"}
    assert validada.folio_solicitud == "RES-2026-000001"
    assert validada.cuenta_origen == "3514126802"
    assert validada.importe == Decimal("0.00")


def test_objeto_vacio_es_r06_sin_nada_capturado():
    validada = validar_solicitud({})

    assert validada.rechazo is CodigoRechazo.R06
    assert validada.campos_invalidos == set(OBLIGATORIOS)
    assert (validada.folio_solicitud, validada.cuenta_origen, validada.importe) == (
        None,
        None,
        None,
    )


def test_ignora_campos_desconocidos():
    assert validar_solicitud(solicitud(campo_extra="x")).rechazo is None


# --- folio_solicitud y su prefijo ---


@pytest.mark.parametrize(
    "folio",
    ["RES-2026-1", "res-2026-000001", "XXX-2026-000001", "RES2026000001", "RES-2026-0000012"],
)
def test_folio_con_formato_invalido_es_r06(folio):
    validada = validar_solicitud(solicitud(folio_solicitud=folio))

    assert validada.campos_invalidos == {"folio_solicitud"}


@pytest.mark.parametrize("folio", ["", "RES-2026-1", "res-2026-000001", "VST-2026-000001"])
def test_folio_invalido_no_se_captura_para_no_chocar_con_el_de_otro_sistema(folio):
    assert validar_solicitud(solicitud(folio_solicitud=folio)).folio_solicitud is None


def test_folio_sin_sistema_no_se_captura():
    validada = validar_solicitud(solicitud(sistema_solicitante=None))

    assert validada.folio_solicitud is None


def test_folio_que_no_cabe_en_su_columna_no_se_captura():
    validada = validar_solicitud(solicitud(folio_solicitud="RES-2026-0000000000001"))

    assert validada.folio_solicitud is None


def test_folio_que_no_es_texto_es_r06_y_no_se_captura():
    validada = validar_solicitud(solicitud(folio_solicitud=2026000001))

    assert (validada.campos_invalidos, validada.folio_solicitud) == ({"folio_solicitud"}, None)


def test_prefijo_del_folio_distinto_al_sistema_es_r06():
    validada = validar_solicitud(solicitud(folio_solicitud="VST-2026-000001"))

    assert validada.campos_invalidos == {"folio_solicitud"}
    assert validada.sistema_solicitante is SistemaSolicitante.RES
    assert validada.folio_solicitud is None


@pytest.mark.parametrize("sistema", list(SistemaSolicitante))
def test_cada_sistema_con_su_propio_folio_es_valido(sistema):
    validada = validar_solicitud(
        solicitud(sistema_solicitante=sistema.value, folio_solicitud=f"{sistema}-2026-000001")
    )

    assert validada.rechazo is None


# --- tipo de operación ---


def test_solicitud_valida_trae_su_tipo_de_operacion():
    assert validar_solicitud(solicitud()).tipo_operacion is TipoOperacion.TRANSFERENCIA


def test_sin_destino_es_retiro():
    assert validar_solicitud(sin("cuenta_destino")).tipo_operacion is TipoOperacion.RETIRO


def test_destino_igual_al_origen_es_deposito():
    validada = validar_solicitud(solicitud(cuenta_destino="3514126802"))

    assert (validada.rechazo, validada.tipo_operacion) == (None, TipoOperacion.DEPOSITO)


def test_destino_mal_escrito_se_registra_como_transferencia_rechazada():
    validada = validar_solicitud(solicitud(cuenta_destino=8103021410))

    assert validada.rechazo is CodigoRechazo.R06
    assert validada.tipo_operacion is TipoOperacion.TRANSFERENCIA
    assert validada.cuenta_destino is None


def test_objeto_vacio_se_registra_como_retiro():
    assert validar_solicitud({}).tipo_operacion is TipoOperacion.RETIRO


# --- sistema_solicitante ---


@pytest.mark.parametrize("sistema", ["XXX", "res", "", 3])
def test_sistema_desconocido_es_r06_y_no_se_captura(sistema):
    validada = validar_solicitud(solicitud(sistema_solicitante=sistema))

    assert "sistema_solicitante" in validada.campos_invalidos
    assert validada.sistema_solicitante is None


# --- cuentas ---


@pytest.mark.parametrize(
    "cuenta",
    ["351412680", "35141268", "35141268021", "351412680a", "３５１４１２６８０２", "", 3514126802],
)
def test_cuenta_origen_que_no_son_10_digitos_es_r06(cuenta):
    validada = validar_solicitud(solicitud(cuenta_origen=cuenta))

    assert validada.campos_invalidos == {"cuenta_origen"}


@pytest.mark.parametrize("cuenta", ["35141268", "351412680a", "35141268021"])
def test_cuenta_origen_invalida_no_se_captura_porque_el_comprobante_solo_admite_10_digitos(cuenta):
    assert validar_solicitud(solicitud(cuenta_origen=cuenta)).cuenta_origen is None


@pytest.mark.parametrize("destino", [None, ""])
def test_cuenta_destino_nula_o_vacia_es_valida_y_queda_nula(destino):
    validada = validar_solicitud(solicitud(cuenta_destino=destino))

    assert (validada.rechazo, validada.cuenta_destino) == (None, None)


def test_cuenta_destino_ausente_es_valida_y_queda_nula():
    validada = validar_solicitud(sin("cuenta_destino"))

    assert (validada.rechazo, validada.cuenta_destino) == (None, None)


@pytest.mark.parametrize("destino", ["810302141", "81030214", "810302141a", "   ", 8103021410])
def test_cuenta_destino_mal_formada_es_r06_y_no_se_captura(destino):
    validada = validar_solicitud(solicitud(cuenta_destino=destino))

    assert validada.campos_invalidos == {"cuenta_destino"}
    assert validada.cuenta_destino is None


# --- fecha_hora ---


@pytest.mark.parametrize(
    ("enviada", "en_hermosillo"),
    [
        ("2026-11-15T09:04:12-07:00", datetime(2026, 11, 15, 9, 4, 12)),
        ("2026-11-15T16:04:12+00:00", datetime(2026, 11, 15, 9, 4, 12)),
        ("2026-11-15T16:04:12Z", datetime(2026, 11, 15, 9, 4, 12)),
        ("2026-11-16T01:04:12+09:00", datetime(2026, 11, 15, 9, 4, 12)),
        ("2026-11-15T09:04:12", datetime(2026, 11, 15, 9, 4, 12)),
        ("2026-11-15 09:04:12.250-07:00", datetime(2026, 11, 15, 9, 4, 12, 250000)),
    ],
)
def test_fecha_hora_se_guarda_sin_zona_en_hora_de_hermosillo(enviada, en_hermosillo):
    validada = validar_solicitud(solicitud(fecha_hora=enviada))

    assert validada.rechazo is None
    assert validada.fecha_hora_solicitud == en_hermosillo
    assert validada.fecha_hora_solicitud.tzinfo is None


@pytest.mark.parametrize(
    "fecha_hora",
    [
        "2026-11-15",
        "15/11/2026 09:04",
        "2026-13-15T09:04:12",
        "hoy",
        1763222652,
        "0001-01-01T00:00:00+14:00",
        "9999-12-31T23:59:59-12:00",
    ],
)
def test_fecha_hora_invalida_es_r06_y_no_se_captura(fecha_hora):
    validada = validar_solicitud(solicitud(fecha_hora=fecha_hora))

    assert validada.campos_invalidos == {"fecha_hora"}
    assert validada.fecha_hora_solicitud is None


# --- importe ---


@pytest.mark.parametrize(
    ("importe", "capturado"),
    [
        (Decimal("9999999999.99"), Decimal("9999999999.99")),
        (Decimal("0.01"), Decimal("0.01")),
        (Decimal("1E+2"), Decimal("100.00")),
        (100, Decimal("100.00")),
        (Decimal("10.500"), Decimal("10.50")),
    ],
)
def test_importe_valido_se_captura_con_dos_decimales(importe, capturado):
    validada = validar_solicitud(solicitud(importe=importe))

    assert validada.rechazo is None
    assert validada.importe == capturado
    assert validada.importe.as_tuple().exponent == -2


@pytest.mark.parametrize(
    ("importe", "capturado"),
    [
        (0, Decimal("0.00")),
        (Decimal("0.00"), Decimal("0.00")),
        (Decimal("-0.01"), Decimal("-0.01")),
        (Decimal("0.001"), None),
        (Decimal("10000000000.00"), None),
        (10**40, None),
        (True, None),
        ("100", None),
        (1.5, None),
        (float("nan"), None),
        (Decimal("NaN"), None),
        (Decimal("Infinity"), None),
    ],
)
def test_importe_invalido_es_r06(importe, capturado):
    validada = validar_solicitud(solicitud(importe=importe))

    assert validada.campos_invalidos == {"importe"}
    assert validada.importe == capturado


def test_nan_del_json_es_r06():
    cuerpo = json.dumps(solicitud(importe=None)).replace('"importe": null', '"importe": NaN')

    validada = validar_solicitud(json.loads(cuerpo, parse_float=Decimal))

    assert validada.campos_invalidos == {"importe"}


# --- textos que Postgres no puede guardar ---


@pytest.mark.parametrize("texto", ["Pago\x00x", "Pago\ud800"], ids=["nul", "surrogate"])
@pytest.mark.parametrize(
    "campo", ["folio_solicitud", "cuenta_origen", "cuenta_destino", "titular_origen", "concepto"]
)
def test_texto_no_almacenable_es_r06_y_no_se_captura(campo, texto):
    validada = validar_solicitud(solicitud(**{campo: texto}))

    assert campo in validada.campos_invalidos
    assert getattr(validada, campo) is None


# --- titular_origen y concepto ---


@pytest.mark.parametrize("titular", ["", "   ", "M" * 121, 42])
def test_titular_vacio_largo_o_no_texto_es_r06(titular):
    validada = validar_solicitud(solicitud(titular_origen=titular))

    assert validada.campos_invalidos == {"titular_origen"}


def test_titular_de_120_caracteres_es_valido():
    assert validar_solicitud(solicitud(titular_origen="M" * 120)).rechazo is None


def test_concepto_es_opcional():
    assert validar_solicitud(sin("concepto")).rechazo is None
    assert validar_solicitud(solicitud(concepto=None)).concepto is None


def test_concepto_de_100_caracteres_es_valido():
    assert validar_solicitud(solicitud(concepto="c" * 100)).concepto == "c" * 100


@pytest.mark.parametrize("concepto", ["c" * 101, 7])
def test_concepto_largo_o_no_texto_es_r06_y_no_se_captura(concepto):
    validada = validar_solicitud(solicitud(concepto=concepto))

    assert (validada.campos_invalidos, validada.concepto) == ({"concepto"}, None)
