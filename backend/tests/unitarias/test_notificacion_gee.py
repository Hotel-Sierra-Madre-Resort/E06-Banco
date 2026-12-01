import asyncio
import json
import logging
from datetime import datetime
from decimal import Decimal

import httpx
import pytest

from app.dominio import ZONA_HORARIA, CodigoRechazo, Estatus, TipoOperacion
from app.esquemas import EdoTransf, serializar_json_decimal
from app.servicios.notificacion_gee import (
    ESPERAS_REINTENTO_SEGUNDOS,
    MAX_CUERPO_LOG,
    NotificadorGEE,
    debe_notificar_gee,
)

URL_GEE = "https://e10-gee-api.vercel.app/api/eventos/estado-transferencia"


def hacer_comprobante(
    *,
    folio_solicitud: str | None = "GEE-2026-000001",
    estatus: Estatus = Estatus.APROBADA,
    codigo_rechazo: CodigoRechazo | None = None,
    importe: Decimal | None = Decimal("1000.00"),
) -> EdoTransf:
    return EdoTransf(
        folio_operacion="OP-2026-000318",
        folio_solicitud=folio_solicitud,
        fecha_hora=datetime(2026, 11, 26, 14, 5, 1, tzinfo=ZONA_HORARIA),
        tipo_operacion=TipoOperacion.TRANSFERENCIA,
        cuenta_origen="4560281937",
        cuenta_destino="9217463805",
        importe=importe,
        estatus=estatus,
        codigo_rechazo=codigo_rechazo,
    )


@pytest.mark.parametrize(
    ("folio", "esperado"),
    [
        ("GEE-2026-000001", True),
        ("GEE-2026-999999", True),
        (None, False),
        ("", False),
        ("RES-2026-000001", False),
        ("gee-2026-000001", False),
    ],
)
def test_debe_notificar_gee_solo_para_prefijo_gee(folio, esperado):
    assert debe_notificar_gee(folio) is esperado


async def test_ignora_comprobante_de_otro_sistema_o_sin_folio():
    peticiones: list[httpx.Request] = []

    def responder(request: httpx.Request) -> httpx.Response:
        peticiones.append(request)
        return httpx.Response(200, json={"recibido": True})

    async with httpx.AsyncClient(transport=httpx.MockTransport(responder)) as cliente:
        notificador = NotificadorGEE(URL_GEE, cliente=cliente)
        await notificador.notificar(hacer_comprobante(folio_solicitud="RES-2026-000001"))
        await notificador.notificar(hacer_comprobante(folio_solicitud=None))

    assert peticiones == []


async def test_envia_post_con_json_decimal_sin_autorizacion_y_log_info(caplog):
    peticiones: list[httpx.Request] = []
    comprobante = hacer_comprobante()

    def responder(request: httpx.Request) -> httpx.Response:
        peticiones.append(request)
        return httpx.Response(200, json={"recibido": True, "ya_registrado": True})

    caplog.set_level(logging.INFO)
    async with httpx.AsyncClient(transport=httpx.MockTransport(responder)) as cliente:
        notificador = NotificadorGEE(URL_GEE, cliente=cliente)
        await notificador.notificar(comprobante)

    assert len(peticiones) == 1
    peticion = peticiones[0]
    assert peticion.method == "POST"
    assert str(peticion.url) == URL_GEE
    assert peticion.headers["content-type"] == "application/json"
    assert "authorization" not in peticion.headers
    assert peticion.content == serializar_json_decimal(comprobante.model_dump())
    assert b'"importe": 1000.00' in peticion.content
    assert b'"fecha_hora": "2026-11-26T14:05:01-07:00"' in peticion.content
    assert b'"codigo_rechazo": null' in peticion.content
    assert any(
        registro.levelno == logging.INFO
        and "OP-2026-000318" in registro.message
        and "GEE-2026-000001" in registro.message
        for registro in caplog.records
    )


async def test_envia_rechazada_con_codigo_rechazo():
    peticiones: list[httpx.Request] = []
    comprobante = hacer_comprobante(estatus=Estatus.RECHAZADA, codigo_rechazo=CodigoRechazo.R03)

    def responder(request: httpx.Request) -> httpx.Response:
        peticiones.append(request)
        return httpx.Response(200, json={"recibido": True})

    async with httpx.AsyncClient(transport=httpx.MockTransport(responder)) as cliente:
        notificador = NotificadorGEE(URL_GEE, cliente=cliente)
        await notificador.notificar(comprobante)

    cuerpo = json.loads(peticiones[0].content)
    assert cuerpo["estatus"] == "RECHAZADA"
    assert cuerpo["codigo_rechazo"] == "R03"


@pytest.mark.parametrize("codigo", [400, 404, 409])
async def test_error_4xx_no_reintenta_y_registra_warning_truncado(caplog, codigo):
    intentos = 0
    esperas_registradas: list[float] = []
    cuerpo_largo = "x" * (MAX_CUERPO_LOG + 120)

    def responder(_request: httpx.Request) -> httpx.Response:
        nonlocal intentos
        intentos += 1
        return httpx.Response(codigo, text=cuerpo_largo)

    async def dormir(segundos: float) -> None:
        esperas_registradas.append(segundos)

    caplog.set_level(logging.WARNING)
    async with httpx.AsyncClient(transport=httpx.MockTransport(responder)) as cliente:
        notificador = NotificadorGEE(URL_GEE, cliente=cliente, dormir=dormir)
        await notificador.notificar(hacer_comprobante())

    assert intentos == 1
    assert esperas_registradas == []
    warnings = [r.message for r in caplog.records if r.levelno == logging.WARNING]
    assert len(warnings) == 1
    assert str(codigo) in warnings[0]
    assert "OP-2026-000318" in warnings[0]
    assert "GEE-2026-000001" in warnings[0]
    assert ("x" * MAX_CUERPO_LOG) in warnings[0]
    assert ("x" * (MAX_CUERPO_LOG + 1)) not in warnings[0]


@pytest.mark.parametrize(
    "fallo",
    [500, 502, 503, httpx.ConnectError("sin red"), httpx.ReadTimeout("timeout")],
)
async def test_error_5xx_o_red_reintenta_y_registra_error_si_se_agota(caplog, fallo):
    intentos = 0
    esperas_registradas: list[float] = []

    def responder(_request: httpx.Request) -> httpx.Response:
        nonlocal intentos
        intentos += 1
        if isinstance(fallo, int):
            return httpx.Response(fallo, text="fallo temporal")
        raise fallo

    async def dormir(segundos: float) -> None:
        esperas_registradas.append(segundos)

    caplog.set_level(logging.WARNING)
    async with httpx.AsyncClient(transport=httpx.MockTransport(responder)) as cliente:
        notificador = NotificadorGEE(URL_GEE, cliente=cliente, dormir=dormir)
        await notificador.notificar(hacer_comprobante())

    assert intentos == len(ESPERAS_REINTENTO_SEGUNDOS)
    assert esperas_registradas == [1, 5, 30]
    errores = [r.message for r in caplog.records if r.levelno == logging.ERROR]
    assert len(errores) == 1
    assert "OP-2026-000318" in errores[0]
    assert "GEE-2026-000001" in errores[0]


async def test_reintento_exitoso_despues_de_503_termina_sin_error(caplog):
    intentos = 0
    esperas_registradas: list[float] = []

    def responder(_request: httpx.Request) -> httpx.Response:
        nonlocal intentos
        intentos += 1
        if intentos < 3:
            return httpx.Response(503, text="ocupado")
        return httpx.Response(200, json={"recibido": True})

    async def dormir(segundos: float) -> None:
        esperas_registradas.append(segundos)

    caplog.set_level(logging.INFO)
    async with httpx.AsyncClient(transport=httpx.MockTransport(responder)) as cliente:
        notificador = NotificadorGEE(URL_GEE, cliente=cliente, dormir=dormir)
        await notificador.notificar(hacer_comprobante())

    assert intentos == 3
    assert esperas_registradas == [1, 5]
    assert not any(r.levelno == logging.ERROR for r in caplog.records)
    assert any(r.levelno == logging.INFO for r in caplog.records)


async def test_propaga_cancelled_error_durante_reintento():
    def responder(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(503)

    async def dormir(_segundos: float) -> None:
        raise asyncio.CancelledError

    async with httpx.AsyncClient(transport=httpx.MockTransport(responder)) as cliente:
        notificador = NotificadorGEE(URL_GEE, cliente=cliente, dormir=dormir)
        with pytest.raises(asyncio.CancelledError):
            await notificador.notificar(hacer_comprobante())


async def test_cerrar_cierra_el_cliente_propio_y_no_sigue_redirecciones():
    notificador = NotificadorGEE(URL_GEE, timeout_s=5.0)
    assert not notificador._cliente.is_closed
    assert notificador._cliente.follow_redirects is False

    await notificador.cerrar()

    assert notificador._cliente.is_closed


async def test_cerrar_no_cierra_un_cliente_inyectado():
    def responder(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(200)

    async with httpx.AsyncClient(transport=httpx.MockTransport(responder)) as cliente:
        notificador = NotificadorGEE(URL_GEE, cliente=cliente)
        await notificador.cerrar()
        assert not cliente.is_closed


async def test_error_4xx_sanea_saltos_de_linea_en_el_warning(caplog):
    def responder(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(400, text="linea 1\nlinea 2\r\nlinea 3")

    caplog.set_level(logging.WARNING)
    async with httpx.AsyncClient(transport=httpx.MockTransport(responder)) as cliente:
        notificador = NotificadorGEE(URL_GEE, cliente=cliente)
        await notificador.notificar(hacer_comprobante())

    warnings = [r.message for r in caplog.records if r.levelno == logging.WARNING]
    assert len(warnings) == 1
    assert "\n" not in warnings[0]
    assert "\r" not in warnings[0]
    assert "linea 1 linea 2 linea 3" in warnings[0]


async def test_excepcion_inesperada_se_registra_y_no_se_propaga(caplog):
    def responder(_request: httpx.Request) -> httpx.Response:
        raise RuntimeError("fallo inesperado")

    caplog.set_level(logging.ERROR)
    async with httpx.AsyncClient(transport=httpx.MockTransport(responder)) as cliente:
        notificador = NotificadorGEE(URL_GEE, cliente=cliente)
        await notificador.notificar(hacer_comprobante())

    errores = [r.message for r in caplog.records if r.levelno == logging.ERROR]
    assert len(errores) == 1
    assert "OP-2026-000318" in errores[0]
    assert "GEE-2026-000001" in errores[0]


async def test_descarta_con_warning_si_la_cola_esta_llena_y_luego_se_recupera(caplog):
    peticiones: list[httpx.Request] = []
    en_espera = asyncio.Event()
    liberar = asyncio.Event()

    def responder(request: httpx.Request) -> httpx.Response:
        peticiones.append(request)
        return httpx.Response(200, json={"recibido": True})

    async def dormir_controlado(_segundos: float) -> None:
        en_espera.set()
        await liberar.wait()

    caplog.set_level(logging.WARNING)
    async with httpx.AsyncClient(transport=httpx.MockTransport(responder)) as cliente:
        notificador = NotificadorGEE(
            URL_GEE,
            esperas=(0.1,),
            max_en_cola=1,
            cliente=cliente,
            dormir=dormir_controlado,
        )
        primera = asyncio.create_task(notificador.notificar(hacer_comprobante()))
        await en_espera.wait()

        await notificador.notificar(hacer_comprobante(folio_solicitud="GEE-2026-000002"))
        liberar.set()
        await primera

        await notificador.notificar(hacer_comprobante(folio_solicitud="GEE-2026-000003"))

    assert len(peticiones) == 2
    warnings = [r.message for r in caplog.records if r.levelno == logging.WARNING]
    assert len(warnings) == 1
    assert "GEE-2026-000002" in warnings[0]
