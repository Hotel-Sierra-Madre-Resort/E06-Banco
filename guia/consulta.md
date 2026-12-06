# Consulta y bitácora

Además de procesar operaciones en `POST /api/transacciones`, el Banco ofrece la **Bitácora de transacciones (IG 6.1)** en [`/`](https://banco-smr.kodicx.dev/) y endpoints de consulta de solo lectura para verificar movimientos y conciliar pagos.

## Bitácora web (`/`)

Disponible en [`https://banco-smr.kodicx.dev/`](https://banco-smr.kodicx.dev/) en modo **solo lectura** (sin inicio de sesión por ahora):

- **Búsqueda y filtros:** por folio de operación/solicitud, cuenta o concepto (`q`), estatus, código de rechazo (`R01`–`R06`), tipo de operación, sistema solicitante y rango de fechas calendario en hora local de Hermosillo (`Desde` / `Hasta`).
- **Enlaces compartibles:** los filtros, el tamaño de página (`25`, `50`, `100`), la página actual y el comprobante abierto (`?folio=OP-...`) se sincronizan en la URL para recargar o compartir un caso específico.
- **Monitoreo en vivo:** indicador de estado del servicio (`GET /api/salud`), botón **Actualizar**, marca de hora de última actualización y modo **Auto 15s**, que refresca el listado y el estado del servicio.
- **Exportación y comprobantes:** copiar CSV al portapapeles, descargar archivo `.csv` (UTF-8 con BOM), exportar a PDF la página visible (su encabezado indica cuántos registros de cuántos y qué página del listado son) y abrir cualquier fila para ver o descargar los formatos oficiales **`FR06-04`** y **`FR06-03`** junto con sus movimientos generados.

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
| `sistema_solicitante` | `RES` \| `VST` \| `VGS` \| `SRE` \| `SPA` \| `GEE` \| `GJA` \| `CIO` | — | Filtra por sistema origen. |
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

## Estado del servicio — `GET /api/salud`

Permite verificar que la API responde y tiene conexión activa con la base de datos.

- **`200`:** `{"estatus": "ok", "base_de_datos": "ok"}`
- **`503` (`SERVICIO_NO_DISPONIBLE`):** la base de datos no responde.

Las consultas de transacciones y de salud responden con `Cache-Control: no-store`: el navegador no guarda copias con saldos ni nombres de titulares.
