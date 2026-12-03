# Referencia

## Enlaces

| | |
|---|---|
| Procesar transacción | `POST https://banco-smr.kodicx.dev/api/transacciones` |
| Listar transacciones | `GET https://banco-smr.kodicx.dev/api/transacciones` |
| Detalle de transacción | `GET https://banco-smr.kodicx.dev/api/transacciones/{folio_operacion}` |
| Estado del servicio | `GET https://banco-smr.kodicx.dev/api/salud` |
| Bitácora web (IG 6.1) | [`https://banco-smr.kodicx.dev/`](https://banco-smr.kodicx.dev/) |
| Contrato interactivo (Swagger) | [`/docs`](https://banco-smr.kodicx.dev/docs) |
| Contrato en OpenAPI (JSON) | [`/openapi.json`](https://banco-smr.kodicx.dev/openapi.json) |
| Colección de Postman | [Pruebas de interconectividad](pruebas.md#coleccion-de-postman) |

Puedes importar `/openapi.json` en Postman, Insomnia o un generador de clientes.

## Límites

| | |
|---|---|
| Solicitudes `POST /api/transacciones` por IP | 10 por segundo, con ráfagas de hasta 20 |
| Consultas `GET` en `/api/` por IP | 20 por segundo, con ráfagas de hasta 40 |
| Tamaño del cuerpo | 64 KB |
| Importe | de 0.01 a 9,999,999,999.99, 2 decimales |
| `titular_origen` | 120 caracteres |
| `concepto` | 100 caracteres |
| `folio_solicitud` | `XXX-AAAA-NNNNNN` |
| Zona horaria | `America/Hermosillo` (UTC−7, sin horario de verano) |

## Glosario

**SolTransf (8)**
: La solicitud de transferencia que tu sistema manda al Banco. Interfaz 8 de la matriz de conectividad; datos del formato FR06-03.

**EdoTransf (9)**
: El comprobante que el Banco te devuelve en la misma respuesta. Interfaz 9; datos del formato FR06-04.

**Folio de solicitud**
: El identificador que genera tu sistema (`XXX-AAAA-NNNNNN`). Hace que cada solicitud se procese una sola vez.

**Folio de operación**
: El identificador que asigna el Banco a cada transacción registrada (`OP-AAAA-NNNNNN`), aprobada o rechazada.

**Cuenta receptora**
: La cuenta comercial de tu área, donde llegan los cobros.

**PR06B**
: El proceso de Procesamiento de Transacciones Bancarias que implementa el Banco.
