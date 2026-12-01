from decimal import Decimal

from app.esquemas import RespuestaJSONDecimal, serializar_json_decimal


def test_serializar_json_decimal_emite_numero_exacto_y_utf8():
    contenido = {"importe": Decimal("16650.00"), "concepto": "Salón Gran Sierra"}

    cuerpo = serializar_json_decimal(contenido)

    assert cuerpo == '{"importe": 16650.00, "concepto": "Salón Gran Sierra"}'.encode()


def test_respuesta_json_decimal_delega_en_serializar_json_decimal():
    contenido = {"importe": Decimal("0.30"), "codigo_rechazo": None}

    respuesta = RespuestaJSONDecimal(contenido)

    assert respuesta.body == b'{"importe": 0.30, "codigo_rechazo": null}'
    assert respuesta.body == serializar_json_decimal(contenido)


def test_serializar_json_decimal_preserva_valor_limite():
    cuerpo = serializar_json_decimal({"importe": Decimal("9999999999.99")})

    assert cuerpo == b'{"importe": 9999999999.99}'
