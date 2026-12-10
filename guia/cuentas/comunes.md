# Cuentas comunes

Estas cuentas no son de ningún equipo en particular. La de Mariana Salcido Ruiz es la cuenta de cliente con la que todos los sistemas prueban sus cobros, igual que en el escenario de prueba del hotel.

| Cuenta | Uso | Titular | Estatus | Saldo inicial |
|---|---|---|---|---|
| `3514126802` | Cliente con fondos (ejemplo del Pr8) | Mariana Salcido Ruiz | ACTIVA | 100,000.00 |
| `8103021410` | Cuenta comercial del hotel | Hotel Resort Sierra Madre | ACTIVA | 0.00 |
| `3514126829` | Saldo insuficiente | Mariana Salcido Ruiz | ACTIVA | 1,500.00 |
| `3514126810` | Cuenta inactiva | Mariana Salcido Ruiz | INACTIVA | 5,000.00 |

En `titular_origen` escribe `Mariana Salcido Ruiz` completo. El Banco no distingue mayúsculas, acentos ni espacios de más, pero `Mariana Salcido` da R04.

## Para qué sirve la cuenta inactiva

- Como `cuenta_origen`, cualquier operación se rechaza con **R01**.
- Como `cuenta_destino` de una transferencia, se rechaza con **R02**.

También obtienes R01 o R02 con un número de 10 dígitos que no exista, por ejemplo `0000000000`.

## Cómo probar fondos insuficientes (R03)

Usa como `cuenta_origen` la `3514126829`, con titular `Mariana Salcido Ruiz`: tiene $1,500.00, así que cualquier cobro mayor se rechaza con **R03**. Un rechazo no mueve saldos, por lo que la cuenta sirve igual para todos los equipos. El saldo en vivo está en [Cuentas y saldos](https://banco-smr.kodicx.dev/cuentas).

!!! warning "El saldo de Mariana es compartido"
    Todos los equipos cobran a la misma cuenta, así que su saldo cambia todo el tiempo. Revisa el saldo actual antes de probar un caso que dependa de él.
