# Errores HTTP

Casi todo responde **200**. Solo hay tres casos en los que no recibes un comprobante.

| Código | `error` | Cuándo pasa | ¿Se registró algo? | Qué hacer |
|---|---|---|---|---|
| **400** | `JSON_INVALIDO` | El cuerpo no es JSON o no es un objeto (`{...}`). | No | Corrige el cuerpo. Puedes reusar el folio. |
| **429** | `DEMASIADAS_SOLICITUDES` | Mandaste más de 10 solicitudes por segundo desde la misma IP (se permite una ráfaga de 20). | No | Espera un momento y reintenta con el **mismo** folio. |
| **503** | `SERVICIO_NO_DISPONIBLE` | La base de datos del Banco no está disponible. | No | Reintenta más tarde con el **mismo** folio. |

Los tres traen un cuerpo con la misma forma:

```json
{
  "error": "SERVICIO_NO_DISPONIBLE",
  "mensaje": "El servicio no está disponible; intente de nuevo más tarde."
}
```

## Por qué nunca hay un 422

Muchos frameworks responden 422 cuando el cuerpo no cumple el esquema. El Banco no: por contrato, una solicitud con datos incompletos o inválidos se **registra** como RECHAZADA R06 y responde 200. Así queda en la bitácora qué sistema mandó qué.

## Sin respuesta (timeout o conexión caída)

Si tu llamada se corta antes de recibir respuesta, no sabes si el Banco alcanzó a procesarla. No pasa nada: reintenta con el **mismo** folio. Si ya se había procesado, recibes el comprobante original y el dinero no se mueve dos veces. Ver [Folios, idempotencia y reintentos](../folios.md).

El Banco normalmente responde en menos de un segundo. Usa un timeout de unos 30 segundos en tu cliente.

## Llama desde tu backend

Llama al Banco desde el servidor de tu sistema, no desde el navegador. El Banco no está configurado para recibir peticiones de páginas web de otros dominios (CORS), así que un `fetch` desde el frontend va a fallar.
