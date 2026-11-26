# Python

Un cliente mínimo con [requests](https://requests.readthedocs.io/) (`pip install requests`). Arma la solicitud, la envía, reintenta cuando conviene y te devuelve el comprobante. Cópialo y cambia `SISTEMA` por tu clave.

```python title="banco.py"
import time
from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal
from zoneinfo import ZoneInfo

import requests

URL_BANCO = "https://banco-smr.kodicx.dev/api/transacciones"
SISTEMA = "SRE"
HERMOSILLO = ZoneInfo("America/Hermosillo")


class BancoNoDisponible(Exception):
    """El Banco no respondió tras varios intentos. Reintenta después con el mismo folio."""


def nuevo_folio(consecutivo: int) -> str:
    return f"{SISTEMA}-{datetime.now(HERMOSILLO).year}-{consecutivo:06d}"


def armar_solicitud(
    folio: str,
    cuenta_origen: str,
    titular_origen: str,
    importe: Decimal | str,
    cuenta_destino: str | None = None,
    concepto: str | None = None,
) -> dict:
    centavos = Decimal(importe).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return {
        "folio_solicitud": folio,
        "sistema_solicitante": SISTEMA,
        "fecha_hora": datetime.now(HERMOSILLO).isoformat(timespec="seconds"),
        "cuenta_origen": cuenta_origen,
        "cuenta_destino": cuenta_destino,
        "titular_origen": titular_origen,
        "importe": float(centavos),
        "concepto": concepto,
    }


def enviar_transaccion(solicitud: dict, intentos: int = 4) -> dict:
    """Devuelve el comprobante (EdoTransf). Reintenta con el mismo folio, así que no cobra dos veces."""
    for intento in range(intentos):
        try:
            respuesta = requests.post(URL_BANCO, json=solicitud, timeout=30)
        except (requests.ConnectionError, requests.Timeout):
            pass
        else:
            if respuesta.status_code == 200:
                return respuesta.json()
            if respuesta.status_code not in (429, 503):
                respuesta.raise_for_status()
        if intento < intentos - 1:
            time.sleep(2**intento)
    raise BancoNoDisponible(solicitud["folio_solicitud"])
```

## Cómo usarlo

```python
from banco import armar_solicitud, enviar_transaccion, nuevo_folio

solicitud = armar_solicitud(
    folio=nuevo_folio(42),  # tu consecutivo persistente
    cuenta_origen="8853016247",
    cuenta_destino="4418720593",
    titular_origen="Jesús Ángel Flores Brockman",
    importe="845.50",
    concepto="Consumo mesa 12, ticket 3391",
)
comprobante = enviar_transaccion(solicitud)

if comprobante["estatus"] == "APROBADA":
    print("Pagado:", comprobante["folio_operacion"])
else:
    print("Rechazado:", comprobante["codigo_rechazo"])
```

## Por qué está hecho así

- **El importe pasa por `Decimal`**. Se redondea a centavos antes de enviarlo, para que un cálculo como `0.1 + 0.2` no termine en R06. Pásalo como texto (`"845.50"`) o como `Decimal`, no como `float`.
- **La solicitud se arma una sola vez**. `enviar_transaccion` reintenta con el mismo cuerpo y el mismo folio; si el Banco ya la había procesado, devuelve el comprobante original.
- **Solo reintenta lo que se puede reintentar**: timeouts, conexión caída, 429 y 503, con esperas de 1, 2 y 4 segundos. Un 400 lanza una excepción, porque reintentarlo no lo arregla.
- **Un rechazo no es una excepción**. Llega como comprobante con `estatus` `RECHAZADA`: tu código decide qué hacer según el `codigo_rechazo`.
- Si se agotan los intentos, `BancoNoDisponible` te dice que la operación quedó pendiente. Guárdala y reintenta más tarde **con el mismo folio**.

!!! note "¿Usas FastAPI, Django o Flask?"
    La función es síncrona. En un endpoint `async` de FastAPI, cámbiala por [httpx](https://www.python-httpx.org/) con `httpx.AsyncClient` (la lógica es la misma) o llámala con `run_in_threadpool`.
