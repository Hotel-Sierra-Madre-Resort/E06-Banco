# curl

Sirve para probar a mano antes de programar. Todos los ejemplos usan las cuentas de VGS: cámbialas por las de [tu equipo](../cuentas/por-equipo.md) y usa un folio nuevo en cada envío.

## Transferencia

```bash
curl -X POST https://banco-smr.kodicx.dev/api/transacciones \
  -H 'Content-Type: application/json' \
  -d '{
    "folio_solicitud": "VGS-2026-000101",
    "sistema_solicitante": "VGS",
    "fecha_hora": "2026-11-26T11:20:00-07:00",
    "cuenta_origen": "2290463718",
    "cuenta_destino": "7731045829",
    "titular_origen": "Jose Fernando Molinares Rosas",
    "importe": 349.90,
    "concepto": "Venta de souvenirs, ticket 1187"
  }'
```

## Depósito

```bash
curl -X POST https://banco-smr.kodicx.dev/api/transacciones \
  -H 'Content-Type: application/json' \
  -d '{
    "folio_solicitud": "VGS-2026-000102",
    "sistema_solicitante": "VGS",
    "fecha_hora": "2026-11-26T11:25:00-07:00",
    "cuenta_origen": "2290463718",
    "cuenta_destino": "2290463718",
    "titular_origen": "Jose Fernando Molinares Rosas",
    "importe": 1000.00,
    "concepto": "Recarga de cuenta de prueba"
  }'
```

## Retiro

```bash
curl -X POST https://banco-smr.kodicx.dev/api/transacciones \
  -H 'Content-Type: application/json' \
  -d '{
    "folio_solicitud": "VGS-2026-000103",
    "sistema_solicitante": "VGS",
    "fecha_hora": "2026-11-26T11:30:00-07:00",
    "cuenta_origen": "2290463718",
    "titular_origen": "Jose Fernando Molinares Rosas",
    "importe": 200.00,
    "concepto": "Retiro de prueba"
  }'
```

## Ver el código HTTP

Agrega `-w '\nHTTP %{http_code}\n'` para ver el código al final de la respuesta. Sirve para distinguir un 200 de un 429 o un 503.

```bash
curl -s -w '\nHTTP %{http_code}\n' -X POST https://banco-smr.kodicx.dev/api/transacciones \
  -H 'Content-Type: application/json' \
  -d 'esto no es JSON'
```

```
{"error": "JSON_INVALIDO", "mensaje": "El cuerpo de la solicitud no es un objeto JSON válido."}
HTTP 400
```

## Desde un archivo

Para no pelearte con las comillas, guarda la solicitud en `solicitud.json` y mándala así:

```bash
curl -X POST https://banco-smr.kodicx.dev/api/transacciones \
  -H 'Content-Type: application/json' \
  --data @solicitud.json
```
