# Solución de problemas

## Me sale R06 y no sé por qué

El comprobante no dice qué campo falló. Las causas más comunes, de la más a la menos frecuente:

- El prefijo del folio no es tu sistema (`RES-...` con `"sistema_solicitante": "SPA"`).
- Las cuentas van como número (`8853016247`) en lugar de texto (`"8853016247"`).
- El importe va como texto (`"845.50"`), es 0 o negativo, o trae más de 2 decimales por un cálculo en punto flotante.
- La fecha no está en ISO 8601 (`26/11/2026`).
- `titular_origen` viene vacío.
- El folio no tiene el formato `XXX-AAAA-NNNNNN` (por ejemplo, 5 dígitos al final en lugar de 6).

Los campos que llegaron mal vienen en `null` en el comprobante. La lista completa está en [La solicitud](transaccion/solicitud.md#detalles-que-causan-r06).

## Me sale R04 y el nombre está bien

- Revisa que mandes el titular de la cuenta de **origen**, no el de la destino.
- Si cobras desde tu receptora, el titular es el nombre del área, por ejemplo `Gestión de Spa (SPA)`, con todo y el paréntesis.
- Mayúsculas, acentos y espacios dobles no importan, pero el nombre tiene que estar completo: `Jesús Flores` no es `Jesús Ángel Flores Brockman`.

## Me sale R03 y la cuenta tenía fondos

Producción es compartida: otros equipos o tus compañeros pueden haber usado la misma cuenta. Recárgala con un [depósito](transaccion/tipos.md#deposito) o pide a Equipo 6 que aplique un depósito de fondos.

Si el R03 es en tu receptora, recuerda que empieza en $0.00.

## Mandé una solicitud nueva y me devolvió un comprobante viejo

Ese `folio_solicitud` ya se había usado. El Banco devuelve el comprobante original sin ver el cuerpo nuevo. Pasa mucho cuando:

- reinicias tu base de datos y tu consecutivo vuelve a empezar;
- dos instancias de tu sistema generan el mismo consecutivo;
- copias un ejemplo de esta guía tal cual.

Ver [Folios, idempotencia y reintentos](folios.md).

## Corregí los datos y me sigue dando el mismo rechazo

Estás reusando el folio. Un rechazo queda registrado con su folio: usa uno nuevo.

## Recibo 429

Estás mandando más de 10 solicitudes por segundo desde la misma IP. Pasa con pruebas de carga o con un ciclo de reintentos sin espera. Espera un momento y reintenta con el mismo folio; los [ejemplos](ejemplos/python.md) ya esperan entre intentos.

## Recibo 503

La base de datos del Banco no está disponible. No se registró nada. Reintenta en unos minutos con el mismo folio; si sigue, avísanos.

## Recibo 404, 405 o una página HTML

- La ruta es exactamente `/api/transacciones`, sin `/` al final.
- El método es `POST`.
- Usa `https://`.

## Mi frontend no puede llamar al Banco (error de CORS)

El Banco no acepta peticiones desde el navegador de otros dominios. Haz la llamada desde tu backend.

## Recibo 422

No viene del Banco: el Banco nunca responde 422. Revisa si es tu propio backend o un proxy intermedio.
