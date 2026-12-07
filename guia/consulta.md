# Consulta y bitácora

Además de procesar operaciones en `POST /api/transacciones`, el Banco ofrece cinco vistas web de **solo lectura** y sus endpoints de consulta para verificar movimientos, revisar saldos y conciliar pagos:

| Vista | Ruta | Para qué sirve |
|---|---|---|
| Bitácora de transacciones | [`/`](https://banco-smr.kodicx.dev/) | Buscar cualquier transacción y abrir su comprobante. |
| Panel de integración | [`/panel`](https://banco-smr.kodicx.dev/panel) | Ver cuántas operaciones manda cada sistema y por qué se rechazan. |
| Cuentas y saldos | [`/cuentas`](https://banco-smr.kodicx.dev/cuentas) | Ver el saldo en vivo de las cuentas de prueba. |
| Estado de cuenta | `/cuentas/{numero_cuenta}` | Ver los movimientos de una cuenta en un periodo. |
| Libro de movimientos | [`/movimientos`](https://banco-smr.kodicx.dev/movimientos) | Revisar cada cargo y abono registrado en el Banco. |

Ninguna pide inicio de sesión por ahora. (`BCO` identifica ajustes directos realizados por el Banco.)

## Bitácora web (`/`)

Disponible en [`https://banco-smr.kodicx.dev/`](https://banco-smr.kodicx.dev/) en modo **solo lectura** (sin inicio de sesión por ahora):

- **Búsqueda y filtros:** por folio de operación/solicitud, cuenta o concepto (`q`), estatus, código de rechazo (`R01`–`R06`), tipo de operación, sistema solicitante y rango de fechas calendario en hora local de Hermosillo (`Desde` / `Hasta`).
- **Enlaces compartibles:** los filtros, el tamaño de página (`25`, `50`, `100`), la página actual y el comprobante abierto (`?folio=OP-...`) se sincronizan en la URL para recargar o compartir un caso específico.
- **Monitoreo en vivo:** indicador de estado del servicio (`GET /api/salud`), botón **Actualizar**, marca de hora de última actualización y modo **Auto 15s**, que refresca el listado y el estado del servicio.
- **Exportación y comprobantes:** copiar CSV al portapapeles, descargar archivo `.csv` (UTF-8 con BOM), exportar a PDF la página visible (su encabezado indica cuántos registros de cuántos y qué página del listado son) y abrir cualquier fila para ver o descargar los formatos oficiales **`FR06-04`** y **`FR06-03`** junto con sus movimientos generados.

## Panel de integración (`/panel`)

Resume la actividad del Banco en un periodo (`Hoy`, `7 días`, `30 días` o `Todo`, o fechas `Desde` / `Hasta` personalizadas; el periodo queda en la URL):

- **Indicadores:** transacciones, aprobadas (con porcentaje), rechazadas (con tasa de rechazo) e importe aprobado.
- **Actividad por día:** barras de aprobadas y rechazadas.
- **Integración por sistema:** una fila por cada uno de los 8 sistemas con sus totales, el porcentaje de rechazo, el código de rechazo más frecuente y la última actividad. Si en el periodo hubo ajustes realizados por el Banco, aparece también una fila para `BCO` («Banco»). Al hacer clic en una fila se abre la bitácora filtrada por ese sistema y periodo.
- **Rechazos por código:** R01–R06 con su total, el motivo y una pista para corregirlo. Cada código abre la bitácora filtrada.
- **Por tipo de operación:** transferencias, depósitos y retiros con su total y porcentaje aprobado.

## Cuentas y saldos (`/cuentas`)

Lista las cuentas de prueba con su **saldo actual**. Se puede buscar por número o titular y filtrar por sistema, tipo de cliente y estatus (por ejemplo, [`/cuentas?sistema=RES`](https://banco-smr.kodicx.dev/cuentas?sistema=RES)). El listado visible se puede copiar o descargar en CSV. Al hacer clic en una fila se abre su estado de cuenta.

## Estado de cuenta (`/cuentas/{numero_cuenta}`)

Muestra los datos de la cuenta, el saldo actual y, para el periodo elegido (por defecto los últimos 30 días), el **saldo inicial, abonos, cargos y saldo final**, la evolución del saldo y la tabla de movimientos. El folio de cada movimiento abre su comprobante y la contraparte abre el estado de cuenta de la otra cuenta. Si la cuenta tiene rechazos, un enlace lleva a la bitácora filtrada. Se puede descargar en CSV o exportar a PDF.

## Libro de movimientos (`/movimientos`)

Reúne en un solo listado cronológico los movimientos contables (`DEPOSITO` y `RETIRO`) de las cuentas visibles, sin mezclar transacciones rechazadas. Permite buscar por folio, cuenta, titular o concepto y filtrar por cuenta, tipo de movimiento, tipo de operación, sistema origen (incluyendo `BCO` cuando hay ajustes del Banco) y fechas en hora de Hermosillo. El folio abre el comprobante y el número de cuenta abre su estado de cuenta. Se puede copiar o descargar en CSV y exportar a PDF.

---

## Listar transacciones — `GET /api/transacciones`

Devuelve las transacciones ordenadas de la más reciente a la más antigua (`fecha_hora DESC, folio_operacion DESC`).

### Parámetros de consulta

| Parámetro | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `q` | texto (máx. 120) | — | Busca coincidencia parcial en `folio_operacion`, `folio_solicitud`, `cuenta_origen`, `cuenta_destino` o `concepto`. |
| `estatus` | `APROBADA` \| `RECHAZADA` | — | Filtra por resultado final. |
| `codigo_rechazo` | `R01`–`R06` | — | Filtra por código de rechazo específico. |
| `tipo_operacion` | `TRANSFERENCIA` \| `DEPOSITO` \| `RETIRO` | — | Filtra por tipo de operación. |
| `sistema_solicitante` | `RES` \| `VST` \| `VGS` \| `SRE` \| `SPA` \| `GEE` \| `GJA` \| `CIO` \| `BCO` | — | Filtra por sistema origen (`BCO` identifica ajustes del Banco). |
| `desde` | fecha `AAAA-MM-DD` | — | Incluye operaciones desde las `00:00:00` (Hermosillo, `UTC−7`) de esa fecha. |
| `hasta` | fecha `AAAA-MM-DD` | — | Incluye operaciones hasta las `23:59:59.999999` (Hermosillo) de esa fecha. |
| `limite` | entero `1..500` | `100` | Cantidad máxima de registros por página. |
| `desplazamiento` | entero `0..1000000` | `0` | Cantidad de registros a omitir para paginación. |

!!! note "Validación de parámetros"
    Si un parámetro tiene formato inválido o `desde` es posterior a `hasta`, el endpoint responde `422`.

### Ejemplo de respuesta (`200`)

```json
{
  "total": 1,
  "limite": 100,
  "desplazamiento": 0,
  "transacciones": [
    {
      "folio_operacion": "OP-2026-000001",
      "folio_solicitud": "RES-2026-000001",
      "fecha_hora": "2026-11-15T09:04:12-07:00",
      "tipo_operacion": "TRANSFERENCIA",
      "cuenta_origen": "3514126802",
      "cuenta_destino": "8103021410",
      "importe": 16650.00,
      "estatus": "APROBADA",
      "codigo_rechazo": null,
      "sistema_solicitante": "RES",
      "concepto": "Pago reservación SMR-2026-00142"
    }
  ]
}
```

---

## Consultar detalle — `GET /api/transacciones/{folio_operacion}`

Devuelve el comprobante completo de una transacción (`titular_origen`, `motivo_rechazo`, `fecha_hora_solicitud` y la lista de `movimientos` ordenados `RETIRO` → `DEPOSITO`, o `[]` si fue rechazada).

- **`200`:** detalle encontrado.
- **`404` (`TRANSACCION_NO_ENCONTRADA`):** el folio no existe o no cumple el formato `OP-AAAA-NNNNNN`.
- **`503` (`SERVICIO_NO_DISPONIBLE`):** la base de datos no está disponible.

---

## Resumen de operación — `GET /api/resumen`

Devuelve los agregados que usa el panel. Acepta `desde` y `hasta` (`AAAA-MM-DD`, hora de Hermosillo, igual que en `GET /api/transacciones`); sin fechas resume todo el historial.

```json
{
  "desde": "2026-11-05",
  "hasta": "2026-12-05",
  "totales": {
    "total": 152, "aprobadas": 69, "rechazadas": 83,
    "importe_aprobado": 184350.00,
    "ultima_actividad": "2026-12-03T16:49:36-07:00"
  },
  "por_sistema": [
    {
      "sistema_solicitante": "RES", "total": 102, "aprobadas": 44, "rechazadas": 58,
      "importe_aprobado": 120400.00, "codigo_rechazo_frecuente": "R03",
      "ultima_actividad": "2026-12-03T16:49:36-07:00"
    }
  ],
  "por_codigo": [
    { "codigo_rechazo": "R01", "motivo": "Cuenta origen inexistente o inactiva", "total": 11 }
  ],
  "por_tipo": [
    { "tipo_operacion": "TRANSFERENCIA", "total": 120, "aprobadas": 52 }
  ],
  "por_dia": [
    { "fecha": "2026-11-26", "aprobadas": 12, "rechazadas": 21 }
  ]
}
```

- `por_sistema` trae siempre los 8 sistemas (RES, VST, VGS, SRE, SPA, GEE, GJA, CIO), con ceros y `ultima_actividad: null` si no tuvieron actividad. `BCO` («Banco») solo se incluye si hubo ajustes realizados por el Banco en el periodo. Si hubo rechazos R06 sin sistema solicitante, se agrega al final una fila con `sistema_solicitante: null`.
- `codigo_rechazo_frecuente` es el código con más rechazos del sistema (en empate, el menor); `null` si no tiene rechazos.
- `por_codigo` trae siempre R01–R06 y `por_tipo` los 3 tipos de operación. `por_dia` solo incluye los días con actividad, del más antiguo al más reciente.
- `importe_aprobado` suma solo las transacciones APROBADAS.
- **`422`:** fecha inválida o `desde` posterior a `hasta`. **`503` (`SERVICIO_NO_DISPONIBLE`):** la base de datos no está disponible.

---

## Listar cuentas — `GET /api/cuentas`

Devuelve las cuentas de prueba con su saldo actual, ordenadas por sistema (primero las comunes), con la cuenta receptora antes que las de cliente, y por número de cuenta. Nunca incluye el RFC ni el correo del cliente.

| Parámetro | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `q` | texto (máx. 120) | — | Coincidencia parcial en el número de cuenta o el nombre del titular. |
| `sistema` | `RES` \| `VST` \| `VGS` \| `SRE` \| `SPA` \| `GEE` \| `GJA` \| `CIO` | — | Cuentas de ese sistema. |
| `tipo_cliente` | `GENERAL` \| `COMERCIAL` | — | Clientes o cuentas receptoras. |
| `estatus` | `ACTIVA` \| `INACTIVA` | — | Estatus de la cuenta. |
| `limite` | entero `1..500` | `100` | Registros por página. |
| `desplazamiento` | entero `0..1000000` | `0` | Registros a omitir. |

```json
{
  "total": 1,
  "limite": 100,
  "desplazamiento": 0,
  "cuentas": [
    {
      "numero_cuenta": "6620318475",
      "titular": "Ángel Antonio Apáez Acuña",
      "tipo_cliente": "GENERAL",
      "estatus": "ACTIVA",
      "saldo": 36869.50,
      "fecha_apertura": "2026-01-01",
      "sistema": "RES",
      "ultimo_movimiento": "2026-12-03T16:49:36-07:00"
    }
  ]
}
```

`sistema` es `null` en las [cuentas comunes](cuentas/comunes.md) y `ultimo_movimiento` es `null` si la cuenta no tiene movimientos.

---

## Consultar una cuenta — `GET /api/cuentas/{numero_cuenta}`

Devuelve los mismos campos que el listado más `transacciones_rechazadas`: cuántas transacciones RECHAZADAS tienen esa cuenta como origen o destino.

---

## Movimientos de una cuenta — `GET /api/cuentas/{numero_cuenta}/movimientos`

Devuelve el estado de cuenta: los totales del periodo y los movimientos, del más reciente al más antiguo. Acepta `desde`, `hasta`, `limite` (`1..500`, `100` por defecto) y `desplazamiento`.

```json
{
  "numero_cuenta": "6620318475",
  "periodo": {
    "desde": "2026-11-01", "hasta": "2026-12-05",
    "saldo_inicial": 50000.00, "abonos": 1250.00, "cargos": 14380.50, "saldo_final": 36869.50
  },
  "total": 44, "limite": 25, "desplazamiento": 0,
  "movimientos": [
    {
      "folio_operacion": "OP-2026-000148", "fecha_hora": "2026-12-03T16:49:36-07:00",
      "tipo_movimiento": "RETIRO", "tipo_operacion": "TRANSFERENCIA",
      "importe": 1850.00, "saldo_resultante": 36869.50,
      "contraparte": "2047391856", "sistema_solicitante": "RES",
      "concepto": "Anticipo de reservación"
    }
  ]
}
```

- `periodo` se calcula sobre todo el rango de fechas, no solo sobre la página: siempre se cumple `saldo_inicial + abonos − cargos = saldo_final`.
- `tipo_movimiento` es `DEPOSITO` (abono) o `RETIRO` (cargo). `contraparte` es la otra cuenta en una TRANSFERENCIA y `null` en depósitos y retiros.

Errores de los dos endpoints de una cuenta:

- **`404` (`CUENTA_NO_ENCONTRADA`):** la cuenta no existe, no está disponible para consulta o el número no tiene 10 dígitos.
- **`422`:** parámetro inválido o `desde` posterior a `hasta`.
- **`503` (`SERVICIO_NO_DISPONIBLE`):** la base de datos no está disponible.

---

## Libro de movimientos — `GET /api/movimientos`

Devuelve el libro contable global ordenado del movimiento más reciente al más antiguo (`fecha_hora DESC`, y del último generado al primero). Solo incluye movimientos de operaciones aprobadas y cuentas visibles; nunca expone `rfc` ni `correo`.

| Parámetro | Tipo | Por defecto | Descripción |
|---|---|---|---|
| `q` | texto (máx. 120) | — | Coincidencia parcial en `folio_operacion`, `numero_cuenta`, `titular` o `concepto`. |
| `numero_cuenta` | 10 dígitos | — | Filtra los movimientos de una cuenta específica. |
| `tipo_movimiento` | `DEPOSITO` \| `RETIRO` | — | Filtra abonos (`DEPOSITO`) o cargos (`RETIRO`). |
| `tipo_operacion` | `TRANSFERENCIA` \| `DEPOSITO` \| `RETIRO` | — | Filtra por tipo de operación de origen. |
| `sistema_solicitante` | `RES` \| `VST` \| `VGS` \| `SRE` \| `SPA` \| `GEE` \| `GJA` \| `CIO` \| `BCO` | — | Filtra por sistema origen (`BCO` corresponde a ajustes del Banco). |
| `desde` | fecha `AAAA-MM-DD` | — | Movimientos desde las `00:00:00` (Hermosillo, `UTC−7`). |
| `hasta` | fecha `AAAA-MM-DD` | — | Movimientos hasta las `23:59:59.999999` (Hermosillo). |
| `limite` | entero `1..500` | `100` | Registros por página. |
| `desplazamiento` | entero `0..1000000` | `0` | Registros a omitir. |

```json
{
  "total": 2,
  "limite": 100,
  "desplazamiento": 0,
  "movimientos": [
    {
      "folio_operacion": "OP-2026-000042",
      "fecha_hora": "2026-12-06T14:22:10.123456-07:00",
      "numero_cuenta": "4001000001",
      "titular": "Mariana Salcido Ruiz",
      "tipo_movimiento": "RETIRO",
      "tipo_operacion": "TRANSFERENCIA",
      "importe": 1500.00,
      "saldo_resultante": 18500.00,
      "contraparte": "4001000009",
      "sistema_solicitante": "RES",
      "concepto": "Pago reservación SMR-2026-00142"
    }
  ]
}
```

- En transferencias, `contraparte` indica el número de la otra cuenta involucrada; en depósitos y retiros directos vale `null`.
- **`422`:** parámetro fuera de rango, cuenta inválida o `desde` posterior a `hasta`. **`503` (`SERVICIO_NO_DISPONIBLE`):** la base de datos no está disponible.

---

## Estado del servicio — `GET /api/salud`

Permite verificar que la API responde y tiene conexión activa con la base de datos.

- **`200`:** `{"estatus": "ok", "base_de_datos": "ok"}`
- **`503` (`SERVICIO_NO_DISPONIBLE`):** la base de datos no responde.

Todas las consultas (`GET` en `/api/`) responden con `Cache-Control: no-store`: el navegador no guarda copias con saldos ni nombres de titulares.
