# Tipos de operación

El tipo sale de `cuenta_destino`. No hay un campo para indicarlo.

| `cuenta_destino` | Tipo | Qué pasa con el dinero | Rechazos posibles |
|---|---|---|---|
| Distinta de `cuenta_origen` | TRANSFERENCIA | Sale de la origen y entra a la destino | R06, R01, R04, R02, R03, R05 |
| Igual a `cuenta_origen` | DEPOSITO | Entra a la origen | R06, R01, R04, R05 |
| `null`, `""` o no viene | RETIRO | Sale de la origen | R06, R01, R04, R03, R05 |

## Transferencia

Es el caso normal de un cobro: el cliente paga y el dinero pasa de su cuenta a la receptora de tu área.

```json
{
  "cuenta_origen": "3729104658",
  "cuenta_destino": "6094582731",
  "titular_origen": "Juan Ramón Molinares Gutiérrez",
  "importe": 1200.00
}
```

(Solo se muestran los campos que importan aquí; la solicitud completa lleva todos los de [La solicitud](solicitud.md).)

## Depósito

`cuenta_destino` igual a `cuenta_origen`. El importe se suma a esa cuenta y no sale de ninguna otra, así que no se revisan fondos.

```json
{
  "cuenta_origen": "3729104658",
  "cuenta_destino": "3729104658",
  "titular_origen": "Juan Ramón Molinares Gutiérrez",
  "importe": 5000.00
}
```

!!! tip "Para recargar una cuenta de prueba"
    Si tu cuenta de cliente se quedó sin fondos, hazle un depósito con un folio nuevo. El titular tiene que ser el de esa cuenta.

## Retiro

Sin `cuenta_destino` (o con `null` o `""`). El importe se resta de la cuenta de origen, si tiene fondos.

```json
{
  "cuenta_origen": "3729104658",
  "titular_origen": "Juan Ramón Molinares Gutiérrez",
  "importe": 300.00
}
```

En el comprobante, `cuenta_destino` viene `null`.
