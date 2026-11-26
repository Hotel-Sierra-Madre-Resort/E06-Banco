# Inicio rápido

En cinco minutos vas a mandar tu primera transacción a producción y ver el comprobante.

## 1. Elige tus cuentas

Busca tu sistema en [Cuentas por equipo](cuentas/por-equipo.md) y anota:

- la **cuenta de cliente con fondos** y su titular: de ahí sale el dinero;
- la **cuenta receptora** de tu área: ahí llega.

En este ejemplo usamos las de RES. Cambia los cuatro valores marcados por los tuyos.

## 2. Manda la solicitud

```bash
curl -X POST https://banco-smr.kodicx.dev/api/transacciones \
  -H 'Content-Type: application/json' \
  -d '{
    "folio_solicitud": "RES-2026-900001",
    "sistema_solicitante": "RES",
    "fecha_hora": "2026-11-26T10:30:00-07:00",
    "cuenta_origen": "6620318475",
    "cuenta_destino": "2047391856",
    "titular_origen": "Ángel Antonio Apáez Acuña",
    "importe": 150.00,
    "concepto": "Prueba de integración"
  }'
```

- `sistema_solicitante` y el prefijo de `folio_solicitud` son tu clave de sistema.
- `cuenta_origen` y `titular_origen`: tu cuenta con fondos y su titular, escrito tal como aparece en la tabla.
- `cuenta_destino`: tu cuenta receptora.
- En `folio_solicitud`, cambia los últimos seis dígitos por cualquier otro número. Si ese folio ya se usó (por ejemplo, porque alguien más copió este mismo ejemplo), el Banco no procesa nada y te devuelve el comprobante de la primera vez (ver [Folios](folios.md)).

## 3. Lee el comprobante

```json
{
  "folio_operacion": "OP-2026-000123",
  "folio_solicitud": "RES-2026-900001",
  "fecha_hora": "2026-11-26T10:30:01-07:00",
  "tipo_operacion": "TRANSFERENCIA",
  "cuenta_origen": "6620318475",
  "cuenta_destino": "2047391856",
  "importe": 150.00,
  "estatus": "APROBADA",
  "codigo_rechazo": null
}
```

Si `estatus` es `APROBADA`, el dinero ya se movió. Guarda el `folio_operacion`: es el número del comprobante en el Banco.

## 4. Provoca un rechazo

Cambia el importe a `999999.00` y usa un folio nuevo. Tu cuenta no tiene tanto saldo, así que recibes:

```json
{
  "estatus": "RECHAZADA",
  "codigo_rechazo": "R03"
}
```

(Solo se muestran los campos que cambian.) Un rechazo también responde **200**: la solicitud se procesó bien, solo que el Banco no la aprobó. Los códigos están en [Códigos R01–R06](errores/rechazos.md).

## Siguiente paso

Lee [La solicitud](transaccion/solicitud.md) para conocer las reglas de cada campo y después copia la función de tu lenguaje en [Ejemplos de implementación](ejemplos/curl.md).
