# Cuentas comunes

Estas cuentas no son de ningún equipo en particular. Son las de los ejemplos del Pr8 y una cuenta inactiva para probar los rechazos por cuenta.

| Cuenta | Uso | Titular | Estatus | Saldo inicial |
|---|---|---|---|---|
| `3514126802` | Cliente con fondos (ejemplo del Pr8) | Mariana Salcido Ruiz | ACTIVA | 20,000.00 |
| `7448067658` | Cliente con saldo bajo (ejemplo del Pr8) | Luis Fernando Arce Molina | ACTIVA | 1,500.00 |
| `8103021410` | Cuenta comercial del hotel | Hotel Resort Sierra Madre | ACTIVA | 0.00 |
| `3514126810` | Cuenta inactiva | Mariana Salcido Ruiz | INACTIVA | 5,000.00 |

## Para qué sirve la cuenta inactiva

- Como `cuenta_origen`, cualquier operación se rechaza con **R01**.
- Como `cuenta_destino` de una transferencia, se rechaza con **R02**.

También obtienes R01 o R02 con un número de 10 dígitos que no exista, por ejemplo `0000000000`.

!!! tip
    Para tus pruebas normales usa las cuentas de tu equipo. Las del Pr8 las usan todos y su saldo cambia todo el tiempo.
