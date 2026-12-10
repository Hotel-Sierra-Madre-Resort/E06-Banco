# La respuesta (EdoTransf)

Si el Banco pudo leer tu solicitud, responde **200** con el comprobante: la interfaz **EdoTransf (9)**, con los datos del formato FR06-04. Llega en la misma llamada, aprobada o rechazada.

```json
{
  "folio_operacion": "OP-2026-000318",
  "folio_solicitud": "SRE-2026-000042",
  "fecha_hora": "2026-11-26T14:05:01-07:00",
  "tipo_operacion": "TRANSFERENCIA",
  "cuenta_origen": "3514126802",
  "cuenta_destino": "4418720593",
  "importe": 845.50,
  "estatus": "APROBADA",
  "codigo_rechazo": null
}
```

## Campos

| Campo | Qué es | ¿Puede ser `null`? |
|---|---|---|
| `folio_operacion` | Número del comprobante en el Banco: `OP-AAAA-NNNNNN`. | No |
| `folio_solicitud` | Tu folio, tal como lo mandaste. | Sí, si era inválido (R06) |
| `fecha_hora` | Cuándo **procesó** el Banco la operación, en hora de Hermosillo (`-07:00`). No es la `fecha_hora` que mandaste. | No |
| `tipo_operacion` | `TRANSFERENCIA`, `DEPOSITO` o `RETIRO`. | No |
| `cuenta_origen` | La cuenta de origen. | Sí, si era inválida (R06) |
| `cuenta_destino` | La cuenta de destino. En un depósito es la misma que la origen. | Sí, en un retiro o si era inválida |
| `importe` | El importe, con dos decimales. | Sí, si era inválido (R06) |
| `estatus` | `APROBADA` o `RECHAZADA`. | No |
| `codigo_rechazo` | `R01` a `R06`, solo si se rechazó. | Sí, cuando es `APROBADA` |

## Cómo interpretarla

Fíjate primero en `estatus`:

- **`APROBADA`**: el dinero ya se movió. No hay nada más que confirmar.
- **`RECHAZADA`**: no se movió nada. El motivo está en `codigo_rechazo` (ver [Códigos R01–R06](../errores/rechazos.md)).

Un rechazo **no** es un error HTTP. Si tu código solo revisa que la respuesta sea 200, vas a dar por buenos pagos rechazados.

## Qué guardar en tu sistema

Como mínimo, guarda junto a tu operación:

- `folio_operacion`, para cualquier aclaración con el Banco;
- `estatus` y `codigo_rechazo`;
- `fecha_hora`, si necesitas la hora oficial del pago.

!!! note "Los rechazos también tienen folio"
    El Banco registra todas las solicitudes que puede leer, aprobadas o no, y a cada una le asigna un `folio_operacion`. Que tenga folio no quiere decir que se aprobó.
