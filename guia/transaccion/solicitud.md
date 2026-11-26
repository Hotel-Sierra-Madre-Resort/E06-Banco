# La solicitud (SolTransf)

Es el cuerpo JSON que mandas en `POST /api/transacciones`. Corresponde a la interfaz **SolTransf (8)** de la matriz de conectividad y a los datos del formato FR06-03.

```json
{
  "folio_solicitud": "SRE-2026-000042",
  "sistema_solicitante": "SRE",
  "fecha_hora": "2026-11-26T14:05:00-07:00",
  "cuenta_origen": "8853016247",
  "cuenta_destino": "4418720593",
  "titular_origen": "Jesús Ángel Flores Brockman",
  "importe": 845.50,
  "concepto": "Consumo mesa 12, ticket 3391"
}
```

## Campos

| Campo | Tipo | Obligatorio | Regla |
|---|---|---|---|
| `folio_solicitud` | texto | sí | `XXX-AAAA-NNNNNN`. `XXX` es tu clave de sistema, `AAAA` el año y `NNNNNN` un consecutivo de 6 dígitos. Único para siempre. |
| `sistema_solicitante` | texto | sí | Tu clave: `RES`, `VST`, `VGS`, `SRE`, `SPA`, `GEE`, `GJA` o `CIO`. |
| `fecha_hora` | texto | sí | Fecha y hora ISO 8601 en que tu sistema generó la solicitud. |
| `cuenta_origen` | texto | sí | 10 dígitos. La cuenta de la que sale el dinero. |
| `cuenta_destino` | texto | según el tipo | 10 dígitos. Define el tipo de operación (ver abajo). |
| `titular_origen` | texto | sí | Nombre del titular de `cuenta_origen`, hasta 120 caracteres. |
| `importe` | número | sí | Mayor que 0, con 2 decimales como máximo. |
| `concepto` | texto | no | Hasta 100 caracteres. Puede ir `null` o no ir. |

Si un campo obligatorio falta o no cumple su regla, la transacción se registra como **RECHAZADA R06**. No recibes un error HTTP (ver [Códigos R01–R06](../errores/rechazos.md)).

## Detalles que causan R06

Estos son los errores más comunes. Revísalos antes de buscar el problema en otro lado.

### El folio no corresponde a tu sistema

El prefijo del folio tiene que ser igual a `sistema_solicitante`. `SRE-2026-000042` con `"sistema_solicitante": "SPA"` es R06.

### Las cuentas van como texto, no como número

```json
"cuenta_origen": "8853016247"   // bien
"cuenta_origen": 8853016247     // R06
```

Son siempre 10 dígitos exactos, sin guiones ni espacios.

### El importe va como número, no como texto

```json
"importe": 845.50     // bien
"importe": 845        // bien
"importe": "845.50"   // R06
```

Tampoco se aceptan más de 2 decimales. Ojo con los cálculos en punto flotante: `0.1 + 0.2` da `0.30000000000000004`, y eso es R06. Redondea a 2 decimales antes de enviar (los [ejemplos](../ejemplos/python.md) ya lo hacen).

El importe máximo es 9,999,999,999.99.

### La fecha no tiene formato ISO 8601

Usa `AAAA-MM-DDTHH:MM:SS` con zona horaria, por ejemplo `2026-11-26T14:05:00-07:00`.

- Si mandas otra zona (por ejemplo `Z`, UTC), el Banco la convierte a la hora de Hermosillo.
- Si no mandas zona, se toma como hora de Hermosillo (UTC−7).
- Formatos como `26/11/2026 14:05` son R06.

### El titular viene vacío

`titular_origen` no puede ser `""` ni solo espacios. Si viene, pero no coincide con el de la cuenta, el rechazo es **R04**, no R06.

## Cómo se compara el titular

El Banco compara `titular_origen` con el titular registrado de `cuenta_origen` ignorando:

- mayúsculas y minúsculas;
- acentos;
- espacios al inicio, al final y dobles.

`"jesus angel  FLORES brockman"` coincide con `Jesús Ángel Flores Brockman`. `"Jesús Flores"` no coincide: es R04.

## Qué define el tipo de operación

No mandas el tipo: el Banco lo deduce de `cuenta_destino`.

| `cuenta_destino` | Tipo |
|---|---|
| Distinta de `cuenta_origen` | TRANSFERENCIA |
| Igual a `cuenta_origen` | DEPOSITO |
| `null`, `""` o no viene | RETIRO |

Lo que hace cada uno está en [Tipos de operación](tipos.md).
