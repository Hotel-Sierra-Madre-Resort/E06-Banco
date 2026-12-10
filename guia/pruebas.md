# Pruebas de interconectividad

Antes de dar por terminada tu integración, pruébala contra producción (`https://banco-smr.kodicx.dev`) con la receptora de tu equipo y las cuentas comunes. Esta página tiene la lista de escenarios y la colección de Postman del Banco.

## Escenarios que tu sistema debe cubrir

Usa un folio nuevo en cada uno, salvo en el de folio repetido. Las cuentas son las de [tu equipo](cuentas/por-equipo.md) y las [comunes](cuentas/comunes.md).

| # | Escenario | Cómo provocarlo | Resultado esperado |
|---|---|---|---|
| 1 | Transferencia aprobada | `3514126802` (Mariana Salcido Ruiz) → tu receptora | `APROBADA` |
| 2 | Depósito aprobado | `cuenta_destino` igual a `cuenta_origen` | `APROBADA`, `DEPOSITO` |
| 3 | Retiro aprobado | Sin `cuenta_destino` | `APROBADA`, `RETIRO` |
| 4 | Cuenta de origen inactiva | `cuenta_origen`: `3514126810`, titular `Mariana Salcido Ruiz` | `RECHAZADA`, `R01` |
| 5 | Cuenta de destino inactiva | `cuenta_destino`: `3514126810` | `RECHAZADA`, `R02` |
| 6 | Fondos insuficientes | `cuenta_origen`: `3514126829` (Mariana Salcido Ruiz, $1,500.00), importe mayor (por ejemplo `3800.00`) | `RECHAZADA`, `R03` |
| 7 | Titular distinto | Otro nombre en `titular_origen` | `RECHAZADA`, `R04` |
| 8 | Solicitud inválida | `importe`: `0` | `RECHAZADA`, `R06` |
| 9 | Folio repetido | Reenvía la solicitud del escenario 1 sin cambiar nada | El mismo comprobante: mismo `folio_operacion` |
| 10 | Cuerpo que no es JSON | Manda texto plano | HTTP `400`, `JSON_INVALIDO` |

Para cada uno, revisa además que tu sistema haga lo correcto con la respuesta: que registre el pago, que muestre el motivo del rechazo, que no cobre dos veces.

!!! info "¿Y R05?"
    R05 es un error técnico del Banco y no se provoca con datos normales. La colección de Postman lo fuerza con un depósito que desborda el saldo máximo de la cuenta. No hace falta que lo pruebes, pero tu sistema debe tratarlo como un rechazo que se reintenta con folio nuevo.

## Colección de Postman

El Banco tiene una colección con un request por escenario. Usa la cuenta de Mariana y la receptora de RES, y genera un folio nuevo en cada envío, así que puedes correrla las veces que quieras.

- [Colección](/guia/descargas/banco.postman_collection.json)
- [Entorno de producción](/guia/descargas/produccion.postman_environment.json)

Para usarla:

1. En Postman, **Import** y elige los dos archivos.
2. Selecciona el entorno **Banco producción**.
3. Abre la colección y dale **Run**.

O desde la terminal, con [Newman](https://www.npmjs.com/package/newman):

```bash
npx newman run banco.postman_collection.json -e produccion.postman_environment.json
```

Para probar con tus propias cuentas, duplica la colección y cambia las cuentas, los titulares y el prefijo del folio (`RES`) en el *pre-request script* de la colección.

## Cuando termines

Avísale al Equipo 6 qué escenarios probaste y los `folio_operacion` que obtuviste. Con eso podemos confirmarlos del lado del Banco.
