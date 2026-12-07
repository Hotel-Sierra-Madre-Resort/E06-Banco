# Cuentas por equipo

Cada sistema tiene dos cuentas de prueba:

- **Receptora**: la cuenta comercial de tu área. Ahí llegan los pagos de tus clientes. Empieza en $0.00.
- **Cliente con fondos**: una cuenta con $50,000.00 para que pruebes pagos aprobados.

Para probar el rechazo por fondos insuficientes (R03), manda desde la cuenta con fondos un importe mayor que su saldo actual, por ejemplo `1000000.00`.

La cuenta de cliente está a nombre del líder de cada equipo. En `titular_origen` escribe el nombre tal como aparece aquí; el Banco no distingue mayúsculas, acentos ni espacios de más, pero el nombre tiene que ser el mismo.

!!! warning "Los saldos de producción son compartidos"
    Producción no se reinicia: cada pago que hagas cambia el saldo real de la cuenta, y otros equipos (o tus compañeros) pueden estar usando las mismas. Si una cuenta se queda sin fondos, recárgala con un depósito (ver [Tipos de operación](../transaccion/tipos.md#deposito)). Los saldos de esta página son los iniciales; el saldo actual está en [Cuentas y saldos](https://banco-smr.kodicx.dev/cuentas).

!!! info "Ya no hay cuentas de saldo bajo"
    Desde el 6 de diciembre de 2026 cada líder tiene una sola cuenta de cliente. Las de $100.00 se dieron de baja: si alguna sigue en tu configuración, como origen da R01 y como destino de una transferencia, R02.

## E3 · Gestión de Reservas (RES)

Saldo en vivo: [`/cuentas?sistema=RES`](https://banco-smr.kodicx.dev/cuentas?sistema=RES).

| Cuenta | Uso | Titular | Saldo inicial |
|---|---|---|---|
| `2047391856` | Receptora | Gestión de Reservas (RES) | 0.00 |
| `6620318475` | Cliente con fondos | Ángel Antonio Apáez Acuña | 50,000.00 |

## E5 · Venta de Servicios Turísticos (VST)

Saldo en vivo: [`/cuentas?sistema=VST`](https://banco-smr.kodicx.dev/cuentas?sistema=VST).

| Cuenta | Uso | Titular | Saldo inicial |
|---|---|---|---|
| `5520190034` | Receptora | Venta de Servicios Turísticos (VST) | 0.00 |
| `1193833789` | Cliente con fondos | Héctor Alberto Ramos Parra | 50,000.00 |

## E7 · Venta y Gestión de Souvenirs (VGS)

Saldo en vivo: [`/cuentas?sistema=VGS`](https://banco-smr.kodicx.dev/cuentas?sistema=VGS).

| Cuenta | Uso | Titular | Saldo inicial |
|---|---|---|---|
| `7731045829` | Receptora | Venta y Gestión de Souvenirs (VGS) | 0.00 |
| `2290463718` | Cliente con fondos | Jose Fernando Molinares Rosas | 50,000.00 |

## E8 · Servicio de Restaurante (SRE)

Saldo en vivo: [`/cuentas?sistema=SRE`](https://banco-smr.kodicx.dev/cuentas?sistema=SRE).

| Cuenta | Uso | Titular | Saldo inicial |
|---|---|---|---|
| `4418720593` | Receptora | Servicio de Restaurante (SRE) | 0.00 |
| `8853016247` | Cliente con fondos | Jesús Ángel Flores Brockman | 50,000.00 |

## E9 · Gestión de Spa (SPA)

Saldo en vivo: [`/cuentas?sistema=SPA`](https://banco-smr.kodicx.dev/cuentas?sistema=SPA).

| Cuenta | Uso | Titular | Saldo inicial |
|---|---|---|---|
| `6094582731` | Receptora | Gestión de Spa (SPA) | 0.00 |
| `3729104658` | Cliente con fondos | Juan Ramón Molinares Gutiérrez | 50,000.00 |

## E10 · Gestión y Ejecución de Eventos (GEE)

Saldo en vivo: [`/cuentas?sistema=GEE`](https://banco-smr.kodicx.dev/cuentas?sistema=GEE).

| Cuenta | Uso | Titular | Saldo inicial |
|---|---|---|---|
| `9217463805` | Receptora | Gestión y Ejecución de Eventos (GEE) | 0.00 |
| `4560281937` | Cliente con fondos | Marte López | 50,000.00 |

## E11 · Gestión de Juegos y Apuestas del Casino (GJA)

Saldo en vivo: [`/cuentas?sistema=GJA`](https://banco-smr.kodicx.dev/cuentas?sistema=GJA).

| Cuenta | Uso | Titular | Saldo inicial |
|---|---|---|---|
| `1846093572` | Receptora | Gestión de Juegos y Apuestas del Casino (GJA) | 0.00 |
| `6375920481` | Cliente con fondos | Cristian Jair Alcantar Cienfuegos | 50,000.00 |

## E12 · Servicio de Recepción (CIO)

Saldo en vivo: [`/cuentas?sistema=CIO`](https://banco-smr.kodicx.dev/cuentas?sistema=CIO).

| Cuenta | Uso | Titular | Saldo inicial |
|---|---|---|---|
| `8402736195` | Receptora | Servicio de Recepción (CIO) | 0.00 |
| `5168049327` | Cliente con fondos | Fernando Symonds Ortiz | 50,000.00 |

## ¿Necesitas más cuentas?

Si tu módulo necesita otro cliente o más cuentas para sus pruebas, pídeselas al Equipo 6. Por ahora las cuentas solo se dan de alta del lado del Banco.
