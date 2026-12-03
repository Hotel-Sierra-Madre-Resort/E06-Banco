from datetime import date, datetime
from decimal import Decimal

import pytest
import simplejson
from fastapi.exceptions import RequestValidationError

from app.api.transacciones import RangoFechas, validar_rango_fechas
from app.dominio import CodigoRechazo
from app.esquemas import (
    EstadoSalud,
    ListadoTransacciones,
    RespuestaJSONDecimal,
    ResumenTransaccion,
)
from app.modelos import Transaccion
from app.repositorios.transacciones import FiltrosTransacciones, condiciones_filtro, escapar_like


def test_escapar_like_escapa_barra_porcentaje_y_guion_bajo():
    assert escapar_like(r"100%_desc\final") == r"100\%\_desc\\final"


def test_resumen_transaccion_serializa_fecha_hermosillo_e_importe_decimal():
    transaccion = Transaccion(
        folio_operacion="OP-2026-000001",
        folio_solicitud="RES-2026-000001",
        sistema_solicitante="RES",
        tipo_operacion="TRANSFERENCIA",
        cuenta_origen="3514126802",
        cuenta_destino="8103021410",
        importe=Decimal("16650.00"),
        concepto="Anticipo",
        estatus="APROBADA",
        codigo_rechazo=None,
        fecha_hora=datetime(2026, 11, 15, 9, 4, 12),
    )

    listado = ListadoTransacciones(
        total=1,
        limite=100,
        desplazamiento=0,
        transacciones=[ResumenTransaccion.desde_transaccion(transaccion)],
    )
    cuerpo = simplejson.loads(RespuestaJSONDecimal(listado.model_dump()).body, parse_float=Decimal)

    assert cuerpo["total"] == 1
    assert cuerpo["transacciones"][0]["fecha_hora"] == "2026-11-15T09:04:12-07:00"
    assert cuerpo["transacciones"][0]["importe"] == Decimal("16650.00")
    assert cuerpo["transacciones"][0]["concepto"] == "Anticipo"


def test_estado_salud_serializa_campos_esperados():
    estado = EstadoSalud(estatus="ok", base_de_datos="ok")
    assert estado.model_dump() == {"estatus": "ok", "base_de_datos": "ok"}


def test_condiciones_filtro_incluye_codigo_rechazo_y_rango_de_fechas():
    filtros = FiltrosTransacciones(
        codigo_rechazo=CodigoRechazo.R03,
        desde=date(2026, 11, 20),
        hasta=date(2026, 11, 21),
    )

    condiciones = condiciones_filtro(filtros)

    assert len(condiciones) == 3
    sql = " AND ".join(str(c.compile(compile_kwargs={"literal_binds": True})) for c in condiciones)
    assert "transaccion.codigo_rechazo = 'R03'" in sql
    assert "transaccion.fecha_hora >= '2026-11-20 00:00:00'" in sql
    assert "transaccion.fecha_hora < '2026-11-22 00:00:00'" in sql


def test_condiciones_filtro_acepta_date_max_sin_desbordar():
    assert condiciones_filtro(FiltrosTransacciones(hasta=date.max)) == []


def test_validar_rango_fechas_admite_rangos_abiertos_y_de_un_dia():
    dia = date(2026, 11, 20)

    assert validar_rango_fechas(None, None) == RangoFechas(None, None)
    assert validar_rango_fechas(dia, None) == RangoFechas(dia, None)
    assert validar_rango_fechas(None, dia) == RangoFechas(None, dia)
    assert validar_rango_fechas(dia, dia) == RangoFechas(dia, dia)


def test_validar_rango_fechas_rechaza_desde_posterior_a_hasta():
    with pytest.raises(RequestValidationError) as error:
        validar_rango_fechas(date(2026, 11, 21), date(2026, 11, 20))

    [detalle] = error.value.errors()
    assert detalle["loc"] == ("query", "desde")
