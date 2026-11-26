# Folios, idempotencia y reintentos

`folio_solicitud` es la llave de cada solicitud. El Banco procesa cada folio **una sola vez**. Si llega de nuevo un folio que ya procesó, no vuelve a mover dinero: te devuelve el comprobante original.

Esto te deja reintentar sin miedo a cobrar dos veces, pero también tiene sus trampas.

## Formato

```
SRE-2026-000042
│   │    └── consecutivo de 6 dígitos
│   └── año
└── tu clave de sistema (igual a sistema_solicitante)
```

## Cómo generar folios

- Lleva un consecutivo **persistente** en tu base de datos (una secuencia o una tabla de contadores) y genera el folio a partir de él.
- Genera el folio **una vez por operación**, guárdalo junto a la operación y reúsalo en cada reintento de esa misma operación.
- No generes el folio con un número aleatorio en cada intento: un reintento con folio nuevo es un cobro nuevo.

!!! danger "Producción recuerda todos los folios"
    El Banco de producción no se reinicia. Si borras tu base de datos de pruebas y tu consecutivo vuelve a empezar en `000001`, vas a recibir los comprobantes viejos de esos folios en lugar de procesar pagos nuevos. Si reinicias tu base, arranca el consecutivo en un número que no hayas usado.

## Cuándo reusar el folio y cuándo no

| Lo que pasó | ¿Mismo folio? | Por qué |
|---|---|---|
| No recibiste respuesta (timeout, conexión caída) | **Sí** | Si el Banco ya la procesó, recibes ese comprobante; si no, se procesa ahora. |
| `429 DEMASIADAS_SOLICITUDES` | **Sí** | No se registró nada. |
| `503 SERVICIO_NO_DISPONIBLE` | **Sí** | No se registró nada. |
| `400 JSON_INVALIDO` | Sí | No se registró nada; corrige el cuerpo. |
| `APROBADA` | No hace falta | Ya se cobró. Si lo reenvías, recibes el mismo comprobante. |
| `RECHAZADA` (R01–R06) | **No, usa uno nuevo** | El rechazo quedó registrado con ese folio. Reenviarlo devuelve el mismo rechazo, aunque hayas corregido los datos. |

## Qué compara el Banco al repetir un folio

Nada más que el folio. Si reenvías un folio ya usado con otro importe u otras cuentas, el Banco ignora el cuerpo nuevo y te devuelve el comprobante original. Si recibes un comprobante con datos que no esperabas, revisa que no estés reusando un folio.

## Folios inválidos

Un folio con formato incorrecto, o cuyo prefijo no es tu sistema, da **R06** y no se guarda: no cuenta como usado. Cada envío con ese folio genera una R06 nueva.
