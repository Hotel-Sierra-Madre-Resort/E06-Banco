import asyncio
from collections import Counter
from decimal import Decimal

from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import async_sessionmaker

from app.repositorios.cuentas import RepositorioCuentas
from tests.integracion.datos import contar, enviar, saldo, solicitud

CUENTA_A = "1000000001"
CUENTA_B = "1000000002"
TITULAR_A = "Titular A"
TITULAR_B = "Titular B"


def folio(n: int) -> str:
    return f"RES-2026-{n:06d}"


def retiro(n: int, importe: str) -> dict[str, object]:
    return solicitud(
        folio_solicitud=folio(n),
        cuenta_origen=CUENTA_A,
        cuenta_destino=None,
        titular_origen=TITULAR_A,
        importe=Decimal(importe),
    )


def transferencia(n: int, origen: str, destino: str, titular: str) -> dict[str, object]:
    return solicitud(
        folio_solicitud=folio(n),
        cuenta_origen=origen,
        cuenta_destino=destino,
        titular_origen=titular,
        importe=Decimal("10.00"),
    )


def resultados(respuestas) -> Counter[str]:
    return Counter(
        respuesta.json()["codigo_rechazo"] or respuesta.json()["estatus"]
        for respuesta in respuestas
    )


# --- cargos concurrentes ---


async def test_retiros_concurrentes_aprueban_solo_los_que_alcanza_el_saldo(
    cliente, motor, crear_cuenta
):
    await crear_cuenta(CUENTA_A, saldo="700.00", titular=TITULAR_A)

    respuestas = await asyncio.gather(*(enviar(cliente, retiro(n, "100.00")) for n in range(1, 21)))

    assert resultados(respuestas) == {"APROBADA": 7, "R03": 13}
    assert await saldo(motor, CUENTA_A) == Decimal("0.00")
    assert await contar(motor, "transaccion") == 20
    assert await contar(motor, "movimiento") == 7


async def test_transferencias_cruzadas_concurrentes_no_se_bloquean_entre_si(
    cliente, motor, crear_cuenta
):
    await crear_cuenta(CUENTA_A, saldo="1000.00", titular=TITULAR_A)
    await crear_cuenta(CUENTA_B, saldo="1000.00", titular=TITULAR_B)
    solicitudes = [
        transferencia(n, CUENTA_A, CUENTA_B, TITULAR_A)
        if n % 2
        else transferencia(n, CUENTA_B, CUENTA_A, TITULAR_B)
        for n in range(1, 21)
    ]

    respuestas = await asyncio.gather(*(enviar(cliente, datos) for datos in solicitudes))

    assert resultados(respuestas) == {"APROBADA": 20}
    assert await saldo(motor, CUENTA_A) + await saldo(motor, CUENTA_B) == Decimal("2000.00")


# --- orden de bloqueo ---


BLOQUEAR_CUENTA = text("SELECT 1 FROM cuenta WHERE numero_cuenta = :numero FOR UPDATE")


async def bloquear_en_otra_transaccion(motor, numeros: list[str]) -> None:
    async with async_sessionmaker(motor)() as sesion, sesion.begin():
        await RepositorioCuentas(sesion).bloquear(numeros)


async def esperar_a_que_alguien_espere_un_bloqueo(motor) -> None:
    async with motor.connect() as conexion:
        for _ in range(200):
            if await conexion.scalar(text("SELECT count(*) FROM pg_locks WHERE NOT granted")):
                return
            await asyncio.sleep(0.01)
    raise AssertionError("nadie quedó esperando un bloqueo")


async def esta_bloqueada(motor, numero: str) -> bool:
    async with motor.connect() as conexion:
        try:
            await conexion.execute(text(f"{BLOQUEAR_CUENTA.text} NOWAIT"), {"numero": numero})
        except DBAPIError:
            return True
    return False


async def test_bloquea_las_cuentas_en_orden_de_numero_aunque_se_hayan_creado_al_reves(
    motor, crear_cuenta
):
    await crear_cuenta(CUENTA_B, titular=TITULAR_B)
    await crear_cuenta(CUENTA_A, titular=TITULAR_A)

    async with motor.connect() as retiene_b:
        await retiene_b.execute(BLOQUEAR_CUENTA, {"numero": CUENTA_B})
        bloqueo = asyncio.create_task(bloquear_en_otra_transaccion(motor, [CUENTA_B, CUENTA_A]))
        await esperar_a_que_alguien_espere_un_bloqueo(motor)
        a_ya_estaba_bloqueada = await esta_bloqueada(motor, CUENTA_A)
        await retiene_b.rollback()
    await bloqueo

    assert a_ya_estaba_bloqueada
