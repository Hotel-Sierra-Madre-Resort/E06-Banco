# Códigos R01–R06

Cuando el Banco no aprueba una solicitud, el comprobante trae `"estatus": "RECHAZADA"` y uno de estos códigos en `codigo_rechazo`. La respuesta sigue siendo **200** y no se mueve dinero.

| Código | Motivo | Qué hacer |
|---|---|---|
| **R01** | La cuenta de origen no existe o está inactiva. | Revisa el número. Avísale al cliente que use otra cuenta. |
| **R02** | La cuenta de destino no existe o está inactiva (solo en transferencias). | Revisa la cuenta receptora configurada en tu sistema. |
| **R03** | Fondos insuficientes en la cuenta de origen. | Avísale al cliente. En pruebas, recarga la cuenta con un [depósito](../transaccion/tipos.md#deposito). |
| **R04** | El titular no coincide con el de la cuenta de origen. | Revisa el nombre (ver [cómo se compara](../transaccion/solicitud.md#como-se-compara-el-titular)). |
| **R05** | Error técnico al aplicar los movimientos. Se revirtió todo. | Reintenta con un **folio nuevo**. Si se repite, avísanos. |
| **R06** | Solicitud incompleta o inválida, o importe menor o igual a 0. | Corrige los datos y reintenta con un **folio nuevo**. |

## En qué orden se revisan

El Banco se detiene en la primera regla que falla:

1. **R06**: que la solicitud esté completa y bien formada.
2. **R01**: que la cuenta de origen exista y esté activa.
3. **R04**: que el titular coincida.
4. **R02**: que la cuenta de destino exista y esté activa (solo en transferencias).
5. **R03**: que haya fondos (en transferencias y retiros).
6. **R05**: si algo falla al mover el dinero.

Por eso, una solicitud con la cuenta de origen inactiva **y** sin fondos devuelve R01, no R03.

## R06: el Banco no dice qué campo falló

El comprobante solo trae el código. Si recibes R06, revisa en este orden:

1. ¿El prefijo de `folio_solicitud` es igual a `sistema_solicitante`?
2. ¿Las cuentas van como texto de 10 dígitos?
3. ¿El `importe` es un número (no texto), mayor que 0 y con 2 decimales como máximo?
4. ¿La `fecha_hora` está en ISO 8601?
5. ¿`titular_origen` trae un nombre?
6. ¿Los textos respetan su largo máximo (`titular_origen` 120, `concepto` 100)?

Los campos que llegaron mal vienen en `null` en el comprobante, y eso te da una pista. Más casos en [Solución de problemas](../problemas.md).

## Reintentar después de un rechazo

Un rechazo es definitivo para ese folio. Si mandas el mismo `folio_solicitud` otra vez, aunque hayas corregido los datos, el Banco te devuelve el mismo rechazo sin volver a procesar. Para reintentar, usa un folio nuevo (ver [Folios](../folios.md)).
