from decimal import Decimal

import httpx
import pytest

from app.api.transacciones import obtener_procesador
from app.servicios.notificacion_gee import NotificadorGEE
from tests.integracion.contrato import cliente_que_valida_el_contrato
from tests.integracion.datos import HOTEL, MARIANA, URL, enviar, movimientos, saldo, solicitud

URL_GEE = "https://e10-gee-api.vercel.app/api/eventos/estado-transferencia"
GEE_CON_FONDOS = "4560281937"
GEE_SALDO_BAJO = "7108354926"
GEE_RECEPTORA = "9217463805"


def solicitud_gee(**cambios: object) -> dict[str, object]:
    datos: dict[str, object] = {
        "folio_solicitud": "GEE-2026-000001",
        "sistema_solicitante": "GEE",
        "cuenta_origen": GEE_CON_FONDOS,
        "cuenta_destino": GEE_RECEPTORA,
        "titular_origen": "Marte López",
        "importe": Decimal("1000.00"),
        "concepto": "Anticipo boda, salón Jardín",
        **cambios,
    }
    return solicitud(**datos)


async def crear_cuentas_gee(crear_cuenta, *, con_fondos: str = "5000.00") -> None:
    await crear_cuenta(GEE_CON_FONDOS, saldo=con_fondos, titular="Marte López")
    await crear_cuenta(GEE_SALDO_BAJO, saldo="100.00", titular="Marte López")
    await crear_cuenta(
        GEE_RECEPTORA,
        saldo="0.00",
        titular="Gestión y Ejecución de Eventos (GEE)",
        tipo_cliente="COMERCIAL",
    )


@pytest.fixture
async def entorno_gee(crear_app_de_pruebas):
    app = crear_app_de_pruebas(url_notificacion_gee=URL_GEE)
    assert isinstance(app.state.notificador_gee, NotificadorGEE)
    await app.state.notificador_gee.cerrar()

    peticiones: list[httpx.Request] = []
    respuesta_actual: dict[str, object] = {
        "valor": lambda _req: httpx.Response(200, json={"recibido": True})
    }

    def transportar(request: httpx.Request) -> httpx.Response:
        peticiones.append(request)
        handler = respuesta_actual["valor"]
        return handler(request)

    async def sin_espera(_segundos: float) -> None:
        return None

    cliente_mock = httpx.AsyncClient(transport=httpx.MockTransport(transportar))
    app.state.notificador_gee = NotificadorGEE(
        URL_GEE,
        esperas=(0, 0),
        cliente=cliente_mock,
        dormir=sin_espera,
    )

    try:
        async with cliente_que_valida_el_contrato(app) as cliente:
            yield app, cliente, peticiones, respuesta_actual
    finally:
        await cliente_mock.aclose()


async def test_sin_url_notificacion_gee_no_crea_notificador(app, crear_cuenta, cliente):
    assert app.state.notificador_gee is None
    await crear_cuentas_gee(crear_cuenta)

    respuesta = await enviar(cliente, solicitud_gee())

    assert respuesta.status_code == 200
    assert respuesta.json()["estatus"] == "APROBADA"


async def test_transferencia_aprobada_de_gee_envia_el_mismo_comprobante(
    entorno_gee, crear_cuenta, motor
):
    _, cliente, peticiones, _ = entorno_gee
    await crear_cuentas_gee(crear_cuenta)

    respuesta = await enviar(cliente, solicitud_gee())

    assert respuesta.status_code == 200
    assert respuesta.json()["estatus"] == "APROBADA"
    assert await saldo(motor, GEE_CON_FONDOS) == Decimal("4000.00")
    assert await saldo(motor, GEE_RECEPTORA) == Decimal("1000.00")
    assert len(peticiones) == 1
    assert peticiones[0].content == respuesta.content


async def test_rechazo_r03_de_gee_envia_el_mismo_comprobante(entorno_gee, crear_cuenta):
    _, cliente, peticiones, _ = entorno_gee
    await crear_cuentas_gee(crear_cuenta)

    respuesta = await enviar(
        cliente,
        solicitud_gee(
            folio_solicitud="GEE-2026-000002",
            cuenta_origen=GEE_SALDO_BAJO,
            importe=Decimal("500.00"),
        ),
    )

    assert respuesta.status_code == 200
    assert respuesta.json()["codigo_rechazo"] == "R03"
    assert len(peticiones) == 1
    assert peticiones[0].content == respuesta.content


async def test_rechazo_r06_con_folio_gee_valido_envia_comprobante(entorno_gee):
    _, cliente, peticiones, _ = entorno_gee

    respuesta = await enviar(
        cliente,
        solicitud_gee(folio_solicitud="GEE-2026-000003", cuenta_origen="invalida"),
    )

    assert respuesta.status_code == 200
    assert respuesta.json()["codigo_rechazo"] == "R06"
    assert respuesta.json()["cuenta_origen"] is None
    assert len(peticiones) == 1
    assert peticiones[0].content == respuesta.content


async def test_folio_repetido_de_gee_notifica_el_comprobante_original(entorno_gee, crear_cuenta):
    _, cliente, peticiones, _ = entorno_gee
    await crear_cuentas_gee(crear_cuenta)

    primera = await enviar(cliente, solicitud_gee())
    segunda = await enviar(cliente, solicitud_gee())

    assert primera.content == segunda.content
    assert len(peticiones) == 2
    assert peticiones[0].content == primera.content
    assert peticiones[1].content == segunda.content


async def test_no_notifica_otros_sistemas_r06_sin_folio_ni_json_invalido(entorno_gee, crear_cuenta):
    _, cliente, peticiones, _ = entorno_gee
    await crear_cuenta(MARIANA, saldo="20000.00")
    await crear_cuenta(
        HOTEL, saldo="0.00", titular="Hotel Resort Sierra Madre", tipo_cliente="COMERCIAL"
    )

    otra = await enviar(cliente, solicitud())
    r06_sin_folio = await enviar(
        cliente,
        solicitud_gee(folio_solicitud="RES-2026-000002"),
    )
    r06_folio_malformado = await enviar(
        cliente,
        solicitud_gee(folio_solicitud="GEE-invalido"),
    )
    invalido = await cliente.post(URL, content=b"no json")

    assert otra.status_code == 200
    assert r06_sin_folio.status_code == 200
    assert r06_sin_folio.json()["folio_solicitud"] is None
    assert r06_folio_malformado.status_code == 200
    assert r06_folio_malformado.json()["folio_solicitud"] is None
    assert invalido.status_code == 400
    assert peticiones == []


async def test_503_servicio_no_disponible_no_notifica_a_gee(entorno_gee):
    app, cliente, peticiones, _ = entorno_gee

    class ProcesadorCaido:
        async def procesar(self, _solicitud):
            raise RuntimeError("bd caída")

    app.dependency_overrides[obtener_procesador] = lambda: ProcesadorCaido()
    try:
        respuesta = await enviar(cliente, solicitud_gee())
    finally:
        app.dependency_overrides.clear()

    assert respuesta.status_code == 503
    assert respuesta.json()["error"] == "SERVICIO_NO_DISPONIBLE"
    assert peticiones == []


@pytest.mark.parametrize(
    ("handler", "intentos_esperados"),
    [
        (lambda _req: httpx.Response(400, text="rechazo"), 1),
        (lambda _req: httpx.Response(500, text="error interno"), 2),
        (lambda req: (_ for _ in ()).throw(httpx.ConnectError("sin red", request=req)), 2),
        (lambda req: (_ for _ in ()).throw(httpx.ReadTimeout("", request=req)), 2),
    ],
    ids=["http-400", "http-500", "error-red", "timeout"],
)
async def test_fallo_en_gee_no_afecta_la_transaccion_ni_los_saldos(
    entorno_gee, crear_cuenta, motor, handler, intentos_esperados
):
    _, cliente, peticiones, respuesta_actual = entorno_gee
    respuesta_actual["valor"] = handler
    await crear_cuentas_gee(crear_cuenta)

    respuesta = await enviar(cliente, solicitud_gee())

    assert respuesta.status_code == 200
    assert respuesta.json()["estatus"] == "APROBADA"
    assert await saldo(motor, GEE_CON_FONDOS) == Decimal("4000.00")
    assert await saldo(motor, GEE_RECEPTORA) == Decimal("1000.00")
    assert len(await movimientos(motor)) == 2
    assert len(peticiones) == intentos_esperados
