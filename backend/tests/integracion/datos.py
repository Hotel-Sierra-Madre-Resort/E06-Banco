from decimal import Decimal

import simplejson
from sqlalchemy import text

URL = "/api/transacciones"
MARIANA = "3514126802"
LUIS = "7448067658"
HOTEL = "8103021410"
URL_AJUSTES = "/api/ajustes"
CLAVE_VENTANILLA = "clave-de-la-ventanilla-para-pruebas"


def solicitud(**cambios: object) -> dict[str, object]:
    return {
        "folio_solicitud": "RES-2026-000001",
        "sistema_solicitante": "RES",
        "fecha_hora": "2026-11-15T09:04:12-07:00",
        "cuenta_origen": MARIANA,
        "cuenta_destino": HOTEL,
        "titular_origen": "Mariana Salcido Ruiz",
        "importe": Decimal("16650.00"),
        "concepto": "Pago reservación SMR-2026-00142",
        **cambios,
    }


async def enviar(cliente, datos: dict[str, object]):
    return await cliente.post(URL, content=simplejson.dumps(datos, use_decimal=True))


async def ajustar_como_banco(cliente, numero: str, tipo: str, importe: str):
    return await cliente.post(
        URL_AJUSTES,
        json={"numero_cuenta": numero, "tipo": tipo, "importe": importe, "concepto": "Ajuste"},
        headers={"Authorization": f"Bearer {CLAVE_VENTANILLA}"},
    )


async def saldo(motor, numero: str) -> Decimal:
    async with motor.connect() as conexion:
        return await conexion.scalar(
            text("SELECT saldo FROM cuenta WHERE numero_cuenta = :n"), {"n": numero}
        )


async def movimientos(motor) -> list[tuple[str, str, Decimal, Decimal]]:
    async with motor.connect() as conexion:
        filas = await conexion.execute(
            text(
                "SELECT tipo_movimiento, numero_cuenta, importe, saldo_resultante "
                "FROM movimiento ORDER BY tipo_movimiento DESC"
            )
        )
    return [tuple(fila) for fila in filas]


async def transaccion_guardada(motor):
    async with motor.connect() as conexion:
        return (await conexion.execute(text("SELECT * FROM transaccion"))).one()


async def contar(motor, tabla: str) -> int:
    async with motor.connect() as conexion:
        return await conexion.scalar(text(f"SELECT count(*) FROM {tabla}"))
