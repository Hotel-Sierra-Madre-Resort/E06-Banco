import asyncio
import logging
import time
from collections.abc import Awaitable, Callable
from decimal import Decimal
from typing import Annotated

import pytest
from fastapi import Depends
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.transacciones import obtener_procesador
from app.bd import obtener_sesion
from app.configuracion import Configuracion
from app.main import crear_app
from app.repositorios.cuentas import RepositorioCuentas
from app.repositorios.transacciones import RepositorioTransacciones
from app.servicios.procesador import ProcesadorTransacciones
from tests.integracion.contrato import cliente_que_valida_el_contrato
from tests.integracion.datos import (
    HOTEL,
    MARIANA,
    contar,
    enviar,
    movimientos,
    saldo,
    solicitud,
    transaccion_guardada,
)

Falla = Callable[[AsyncSession], Awaitable[None]]


async def excepcion_de_python(sesion: AsyncSession) -> None:
    raise RuntimeError("fallo inyectado al abonar")


async def error_de_postgres(sesion: AsyncSession) -> None:
    await sesion.execute(text("SELECT 1 / 0"))


FALLAS = [
    pytest.param(excepcion_de_python, id="excepcion-de-python"),
    pytest.param(error_de_postgres, id="error-de-postgres"),
]


def inyectar_repositorios(
    app,
    cuentas: type[RepositorioCuentas] = RepositorioCuentas,
    transacciones: type[RepositorioTransacciones] = RepositorioTransacciones,
) -> None:
    def procesador(sesion: Annotated[AsyncSession, Depends(obtener_sesion)]):
        return ProcesadorTransacciones(sesion, cuentas(sesion), transacciones(sesion))

    app.dependency_overrides[obtener_procesador] = procesador


def inyectar_falla_al_abonar(app, falla: Falla) -> None:
    class CuentasQueFallanAlAbonar(RepositorioCuentas):
        async def abonar(self, numero_cuenta: str, importe: Decimal) -> Decimal:
            await falla(self.sesion)
            raise AssertionError("la falla inyectada debió interrumpir el abono")

    inyectar_repositorios(app, cuentas=CuentasQueFallanAlAbonar)


# --- R05 ---


@pytest.mark.parametrize("falla", FALLAS)
async def test_fallo_al_aplicar_movimientos_responde_r05(app, cliente, cuentas_del_pr8, falla):
    inyectar_falla_al_abonar(app, falla)

    respuesta = await enviar(cliente, solicitud())

    assert respuesta.status_code == 200
    assert (respuesta.json()["estatus"], respuesta.json()["codigo_rechazo"]) == ("RECHAZADA", "R05")


@pytest.mark.parametrize("falla", FALLAS)
async def test_r05_revierte_el_cargo_ya_aplicado(app, cliente, motor, cuentas_del_pr8, falla):
    inyectar_falla_al_abonar(app, falla)

    await enviar(cliente, solicitud())

    assert await saldo(motor, MARIANA) == Decimal("20000.00")
    assert await saldo(motor, HOTEL) == Decimal("0.00")
    assert await movimientos(motor) == []


@pytest.mark.parametrize("falla", FALLAS)
async def test_r05_queda_registrada_sin_movimientos(app, cliente, motor, cuentas_del_pr8, falla):
    inyectar_falla_al_abonar(app, falla)

    await enviar(cliente, solicitud())

    guardada = await transaccion_guardada(motor)
    assert (guardada.estatus, guardada.codigo_rechazo) == ("RECHAZADA", "R05")
    assert (guardada.folio_solicitud, guardada.importe) == ("RES-2026-000001", Decimal("16650.00"))


async def test_r05_deja_la_excepcion_en_el_log(app, cliente, cuentas_del_pr8, caplog):
    inyectar_falla_al_abonar(app, excepcion_de_python)

    with caplog.at_level(logging.ERROR):
        await enviar(cliente, solicitud())

    assert any("fallo inyectado al abonar" in registro.exc_text for registro in caplog.records)


async def test_reenviar_un_folio_que_termino_en_r05_devuelve_la_r05(app, cliente, cuentas_del_pr8):
    inyectar_falla_al_abonar(app, excepcion_de_python)
    original = await enviar(cliente, solicitud())
    app.dependency_overrides.clear()

    reenvio = await enviar(cliente, solicitud())

    assert reenvio.text == original.text


async def test_despues_de_una_r05_la_siguiente_solicitud_se_procesa_normal(
    app, cliente, motor, cuentas_del_pr8
):
    inyectar_falla_al_abonar(app, error_de_postgres)
    await enviar(cliente, solicitud())
    app.dependency_overrides.clear()

    siguiente = await enviar(cliente, solicitud(folio_solicitud="RES-2026-000002"))

    assert siguiente.json()["estatus"] == "APROBADA"
    assert await contar(motor, "transaccion") == 2


async def test_si_otra_solicitud_con_el_folio_se_registra_durante_el_fallo_gana_esa(
    app, cliente, motor, cuentas_del_pr8
):
    async def la_otra_se_registra_y_esta_falla(sesion: AsyncSession) -> None:
        async with motor.begin() as otra_conexion:
            await otra_conexion.execute(
                text(
                    "INSERT INTO transaccion (folio_operacion, folio_solicitud, "
                    "sistema_solicitante, tipo_operacion, estatus, codigo_rechazo, fecha_hora) "
                    "VALUES ('OP-2026-999999', 'RES-2026-000001', 'RES', 'RETIRO', "
                    "'RECHAZADA', 'R06', now())"
                )
            )
        raise RuntimeError("fallo inyectado al abonar")

    inyectar_falla_al_abonar(app, la_otra_se_registra_y_esta_falla)

    respuesta = await enviar(cliente, solicitud())

    assert respuesta.json()["folio_operacion"] == "OP-2026-999999"
    assert await contar(motor, "transaccion") == 1


async def test_otra_restriccion_violada_al_registrar_es_r05_y_no_folio_repetido(
    app, cliente, motor, cuentas_del_pr8
):
    class TransaccionesQueViolanLaFkUnaVez(RepositorioTransacciones):
        ya_fallo = False

        async def registrar(self, transaccion, movimientos) -> None:
            if not self.ya_fallo:
                self.ya_fallo = True
                transaccion.codigo_rechazo = "R99"
                transaccion.estatus = "RECHAZADA"
            await super().registrar(transaccion, movimientos)

    inyectar_repositorios(app, transacciones=TransaccionesQueViolanLaFkUnaVez)

    respuesta = await enviar(cliente, solicitud())

    assert respuesta.status_code == 200
    assert respuesta.json()["codigo_rechazo"] == "R05"
    assert await saldo(motor, MARIANA) == Decimal("20000.00")


async def test_si_tambien_falla_el_registro_de_la_r05_responde_503_sin_dejar_rastro(
    app, cliente, motor, cuentas_del_pr8
):
    class TransaccionesQueNoPuedenRegistrar(RepositorioTransacciones):
        async def registrar(self, transaccion, movimientos) -> None:
            await error_de_postgres(self.sesion)

    inyectar_repositorios(app, transacciones=TransaccionesQueNoPuedenRegistrar)

    respuesta = await enviar(cliente, solicitud())

    assert respuesta.status_code == 503
    assert respuesta.json()["error"] == "SERVICIO_NO_DISPONIBLE"
    assert await contar(motor, "transaccion") == 0
    assert await saldo(motor, MARIANA) == Decimal("20000.00")
    assert await saldo(motor, HOTEL) == Decimal("0.00")


# --- timeouts de la BD ---


def test_esperar_una_conexion_libre_del_pool_toma_a_lo_mas_5_segundos(app):
    # Por defecto serían 30 s, lo mismo que el timeout de nginx: la API debe responder antes.
    assert app.state.motor.pool.timeout() == 5


async def test_la_app_usa_timeouts_de_5_y_10_segundos_por_defecto(app):
    async with app.state.fabrica_sesiones() as sesion:
        assert await sesion.scalar(text("SHOW lock_timeout")) == "5s"
        assert await sesion.scalar(text("SHOW statement_timeout")) == "10s"


async def test_cuenta_bloqueada_mas_que_el_timeout_termina_en_r05_sin_tocar_saldos(
    crear_app_de_pruebas, motor, cuentas_del_pr8
):
    app = crear_app_de_pruebas(timeout_bloqueo_ms=300)
    async with cliente_que_valida_el_contrato(app) as cliente:
        async with motor.connect() as retiene_mariana:
            await retiene_mariana.execute(
                text("SELECT 1 FROM cuenta WHERE numero_cuenta = :n FOR UPDATE"), {"n": MARIANA}
            )
            inicio = time.monotonic()
            # Si el timeout no se aplica, la espera no termina: mejor fallar que colgar la suite.
            bloqueada = await asyncio.wait_for(enviar(cliente, solicitud()), timeout=5)
            espera = time.monotonic() - inicio
            saldos = (await saldo(motor, MARIANA), await saldo(motor, HOTEL))
            await retiene_mariana.rollback()
        liberada = await enviar(cliente, solicitud(folio_solicitud="RES-2026-000002"))

    assert bloqueada.json()["codigo_rechazo"] == "R05"
    assert espera < 2
    assert saldos == (Decimal("20000.00"), Decimal("0.00"))
    assert liberada.json()["estatus"] == "APROBADA"


# --- 503 con la BD caída ---


@pytest.fixture
async def cliente_sin_bd():
    sin_bd = Configuracion(
        _env_file=None, url_bd="postgresql+asyncpg://banco:clave@127.0.0.1:1/banco_pruebas"
    )
    app = crear_app(sin_bd)
    async with cliente_que_valida_el_contrato(app) as cliente:
        yield cliente
    await app.state.motor.dispose()


async def test_bd_caida_responde_503(cliente_sin_bd):
    respuesta = await enviar(cliente_sin_bd, solicitud())

    assert respuesta.status_code == 503
    assert respuesta.json()["error"] == "SERVICIO_NO_DISPONIBLE"
    assert respuesta.json()["mensaje"]


async def test_bd_caida_no_cambia_la_respuesta_a_un_json_invalido(cliente_sin_bd):
    respuesta = await cliente_sin_bd.post("/api/transacciones", content=b"no json")

    assert respuesta.status_code == 400
