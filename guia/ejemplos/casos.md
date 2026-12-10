# Casos por sistema

Un ejemplo de cómo podría usar el Banco cada sistema. Son ilustrativos: el flujo real lo decide cada equipo. En todos, el dinero sale de la cuenta del cliente y llega a la receptora del área.

| Sistema | Cuándo llama al Banco | `concepto` de ejemplo |
|---|---|---|
| RES | El huésped paga el anticipo de su reservación. | `Anticipo reservación SMR-2026-00142` |
| VST | El cliente compra un tour o una excursión. | `Tour Bahía de Kino, 2 personas` |
| VGS | Se cobra una venta en la tienda de souvenirs. | `Venta souvenirs, ticket 1187` |
| SRE | Se cierra la cuenta de una mesa. | `Consumo mesa 12, ticket 3391` |
| SPA | El cliente paga un tratamiento. | `Masaje relajante 60 min, cita 784` |
| GEE | El organizador paga el evento. | `Anticipo boda, salón Jardín, evento 55` |
| GJA | El jugador compra fichas. | `Compra de fichas, mesa 4` |
| CIO | Se liquidan los cargos al hacer el check-out. | `Check-out hab. 312, folio CIO-882` |

!!! tip "Usa `concepto` para tu referencia"
    Pon ahí el número de ticket, reservación o cita de tu sistema. Así cualquiera puede ligar el comprobante del Banco con tu operación. Máximo 100 caracteres.

## Ejemplo completo: cobro en el spa

```json
{
  "folio_solicitud": "SPA-2026-000317",
  "sistema_solicitante": "SPA",
  "fecha_hora": "2026-11-26T16:40:00-07:00",
  "cuenta_origen": "3514126802",
  "cuenta_destino": "6094582731",
  "titular_origen": "Mariana Salcido Ruiz",
  "importe": 1200.00,
  "concepto": "Masaje relajante 60 min, cita 784"
}
```

## Ejemplo: pagar al cliente (reembolso o premio)

Si tu sistema tiene que devolverle dinero al cliente (un reembolso, o el premio de GJA), es una transferencia en sentido contrario: la origen es tu receptora y la destino es la cuenta del cliente. El titular es el nombre del área.

```json
{
  "folio_solicitud": "GJA-2026-000058",
  "sistema_solicitante": "GJA",
  "fecha_hora": "2026-11-26T23:15:00-07:00",
  "cuenta_origen": "1846093572",
  "cuenta_destino": "3514126802",
  "titular_origen": "Gestión de Juegos y Apuestas del Casino (GJA)",
  "importe": 2500.00,
  "concepto": "Premio ruleta, mesa 4"
}
```

La receptora empieza en $10,000.00. Si el pago al cliente es mayor que su saldo actual, el Banco responde R03; para seguir probando, recárgala con un [depósito](../transaccion/tipos.md#deposito).

## Si usas otro lenguaje

No importa en qué esté hecho tu sistema; revisa que tu cliente cumpla esto:

- [ ] Manda `POST` con `Content-Type: application/json` desde tu backend.
- [ ] Las cuentas van como texto de 10 dígitos.
- [ ] El importe va como número, redondeado a 2 decimales.
- [ ] `fecha_hora` va en ISO 8601 con zona horaria.
- [ ] El folio es `TU_CLAVE-AAAA-NNNNNN`, sale de un consecutivo persistente y se guarda con la operación.
- [ ] Revisa `estatus`, no solo el código HTTP.
- [ ] Ante timeout, 429 o 503, reintenta con el mismo folio. Ante un rechazo, usa uno nuevo.
- [ ] Timeout de unos 30 segundos.
