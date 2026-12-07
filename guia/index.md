# Guía de integración del Banco

El Banco (Equipo 6 · BCO) procesa los pagos de todos los sistemas del Hotel Resort Sierra Madre. Si tu módulo cobra algo (una reservación, un consumo, una entrada al spa), le pide al Banco que mueva el dinero y en la misma respuesta recibe el comprobante.

Esta guía es para los equipos que integran su sistema con el Banco: RES, VST, VGS, SRE, SPA, GEE, GJA y CIO. Aquí está todo lo que necesitas: tus cuentas de prueba, cómo armar la solicitud, qué significa cada respuesta y ejemplos listos para copiar.

## Lo esencial

| | |
|---|---|
| URL base | `https://banco-smr.kodicx.dev` |
| Endpoint de cobro | `POST /api/transacciones` |
| Endpoints de consulta | `GET /api/transacciones`, `GET /api/resumen`, `GET /api/cuentas` y `GET /api/salud` ([todos](consulta.md)) |
| Vistas web (solo lectura) | [Bitácora](https://banco-smr.kodicx.dev/), [Panel](https://banco-smr.kodicx.dev/panel) y [Cuentas](https://banco-smr.kodicx.dev/cuentas) |
| Formato | JSON (`Content-Type: application/json`) |
| Autenticación | Ninguna por ahora |
| Contrato (Swagger) | [`/docs`](https://banco-smr.kodicx.dev/docs) |

## Cómo funciona

```mermaid
sequenceDiagram
    participant S as Tu sistema
    participant B as Banco
    S->>B: POST /api/transacciones (SolTransf)
    Note over B: Valida datos, cuentas, titular y fondos
    Note over B: Aplica cargo y abono, registra la transacción
    B-->>S: 200 con el comprobante (EdoTransf)
```

1. Tu sistema manda una **solicitud de transferencia** (SolTransf): de qué cuenta sale el dinero, a cuál va, cuánto y por qué.
2. El Banco valida la solicitud, mueve el dinero y registra la operación.
3. En la misma respuesta HTTP te devuelve el **comprobante** (EdoTransf), aprobado o rechazado.

No hay que consultar después ni esperar un callback: lo que te responde es el resultado final.

## Por dónde empezar

- Si quieres ver una respuesta ya, ve al [Inicio rápido](inicio-rapido.md).
- Busca las cuentas de tu equipo en [Cuentas por equipo](cuentas/por-equipo.md).
- Antes de programar la integración, lee [La solicitud](transaccion/solicitud.md) y [Folios, idempotencia y reintentos](folios.md). Ahí están casi todos los errores que vas a encontrar.
- Para revisar tus transacciones de prueba en vivo, ver el saldo de tus cuentas o conciliar folios, entra a [Consulta y bitácora](consulta.md).
