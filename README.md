# E06-Banco

Microservicio del Banco (Equipo 6 · BCO) para el proyecto Hotel Resort Sierra Madre, de la materia Desarrollo de Software Distribuido II (TecNM Hermosillo). Atiende el proceso PR06B, *Procesamiento de Transacciones Bancarias*.

Los demás sistemas del hotel (RES, VST, VGS, SRE, SPA, GEE, GJA y CIO) le envían una solicitud de transferencia y reciben el comprobante en la misma respuesta.

## Cómo funciona

El servicio expone un endpoint de negocio para transacciones y varias rutas de consulta de solo lectura:

- `POST /api/transacciones`: el cuerpo es la solicitud de transferencia, **SolTransf (8)**, y la respuesta es el comprobante, **EdoTransf (9)**.
  - El tipo de operación sale de `cuenta_destino`:
    - si es distinta de la cuenta de origen, es TRANSFERENCIA;
    - si es igual, es DEPOSITO;
    - si viene vacía, nula o no viene, es RETIRO.
  - Si llega de nuevo un `folio_solicitud` que ya se procesó, se devuelve el comprobante original y no se vuelve a procesar.
- `GET /api/transacciones`: consulta paginada y filtrada (`q`, `estatus`, `codigo_rechazo`, `tipo_operacion`, `sistema_solicitante`, `desde`, `hasta`, `limite`, `desplazamiento`) para la bitácora de transacciones. `desde` y `hasta` son fechas `AAAA-MM-DD` e incluyen el día completo; si `desde` es posterior a `hasta`, responde 422.
- `GET /api/transacciones/{folio_operacion}`: detalle completo con `titular_origen`, `motivo_rechazo`, `fecha_hora_solicitud` y los movimientos generados.
- `GET /api/resumen`: totales, actividad por sistema, rechazos por código, por tipo y por día para el panel de integración. Acepta `desde` y `hasta`.
- `GET /api/cuentas`: cuentas con su saldo actual (`q`, `sistema`, `tipo_cliente`, `estatus`, `limite`, `desplazamiento`) para la vista de cuentas. Nunca incluye el RFC ni el correo.
- `GET /api/cuentas/{numero_cuenta}` y `GET /api/cuentas/{numero_cuenta}/movimientos`: detalle de la cuenta y estado de cuenta del periodo (saldo inicial, abonos, cargos, saldo final y movimientos) para el estado de cuenta.
- `GET /api/movimientos`: libro contable global de movimientos (`q`, `numero_cuenta`, `tipo_movimiento`, `tipo_operacion`, `sistema_solicitante` incluyendo `BCO`, `desde`/`hasta`, paginación).
- `POST /api/ajustes`: depósito o retiro administrativo desde la ventanilla del Banco (registrado con sistema origen `BCO`). Requiere `Authorization: Bearer <CLAVE_VENTANILLA>` (mínimo 32 caracteres); si `CLAVE_VENTANILLA` está vacía, responde `503` (`VENTANILLA_DESHABILITADA`). Protegido en nginx con límite de 5 peticiones por minuto por IP.
- `GET /api/salud`: responde 200 si la base de datos contesta y 503 si no.

Todas las consultas responden con `Cache-Control: no-store`.

En `POST /api/transacciones`, toda solicitud que se pueda leer como JSON responde **200**, ya sea aprobada o rechazada. Si se rechaza, el comprobante trae uno de estos códigos:

| Código | Motivo |
|---|---|
| R01 | La cuenta de origen no existe o está inactiva |
| R02 | La cuenta de destino no existe o está inactiva |
| R03 | Fondos insuficientes |
| R04 | El titular no coincide con el de la cuenta de origen |
| R05 | Error técnico al aplicar los movimientos; se revierte todo |
| R06 | Solicitud incompleta o importe menor o igual a 0 |

Solo hay dos respuestas de error:

- `400 JSON_INVALIDO`: el cuerpo no es un objeto JSON. No se registra nada.
- `503 SERVICIO_NO_DISPONIBLE`: la base de datos no está disponible ni siquiera para registrar la R05.

El contrato completo, con esquemas y ejemplos, está en `/docs`.

## Levantarlo en local

Necesitas Docker con Docker Compose.

```bash
cp .env.example .env
docker compose up -d --build
docker compose run --rm migraciones python -m app.semilla
```

Después abre:

- http://localhost:8080/ — Bitácora de transacciones (solo lectura, con exportación CSV/PDF y formatos oficiales **FR06-03** / **FR06-04**).
- http://localhost:8080/panel — Panel de integración.
- http://localhost:8080/cuentas — Cuentas y saldos; cada cuenta abre su estado de cuenta con exportación CSV/PDF.
- http://localhost:8080/movimientos — Libro de movimientos contables con exportación CSV/PDF.
- http://localhost:8080/ventanilla — Ventanilla administrativa del Banco para aplicar depósitos y retiros con clave Bearer.
- http://localhost:8080/guia/ — Guía de integración.
- http://localhost:8080/docs — Contrato OpenAPI interactivo.

- Al arrancar, la API aplica las migraciones de la base de datos.
- La semilla carga cuentas de prueba. Puedes ejecutarla más de una vez: no duplica cuentas ni cambia saldos.
- Si vas a probar `/ventanilla` o `POST /api/ajustes` en local, define `CLAVE_VENTANILLA` en `.env` con al menos 32 caracteres (vacía los deshabilita con `503`).
- Si el puerto 8080 está ocupado, cambia `PUERTO_LOCAL` en `.env`.

Para probarlo rápido:

```bash
curl -X POST http://localhost:8080/api/transacciones \
  -H 'Content-Type: application/json' \
  -d '{
    "folio_solicitud": "RES-2026-000001",
    "sistema_solicitante": "RES",
    "fecha_hora": "2026-11-15T09:04:12-07:00",
    "cuenta_origen": "3514126802",
    "cuenta_destino": "8103021410",
    "titular_origen": "Mariana Salcido Ruiz",
    "importe": 16650.00,
    "concepto": "Pago reservación SMR-2026-00142"
  }'
```

Con la semilla cargada, esa transferencia se aprueba. Desde `3514126829`, la cuenta de Mariana con poco saldo, la misma transferencia da R03.

## Cuentas de prueba

La semilla crea 13 cuentas:

- `3514126802`, de Mariana Salcido Ruiz, con $100,000.00: la cuenta de cliente con la que todos los sistemas prueban sus cobros.
- `3514126829`, también de Mariana, ACTIVA con $1,500.00, para probar R03 (fondos insuficientes).
- `3514126810`, también de Mariana, INACTIVA con $5,000.00, para probar R01 y R02.
- `8103021410`, la cuenta comercial del hotel, en $0.00.
- Por cada sistema, una cuenta receptora a nombre del área (por ejemplo, `Gestión de Reservas (RES)`) con $10,000.00.
- Una cuenta de prueba para la docente, de Consultoría Tech, con $100,000.00, que aparece en las consultas de cuentas pero no se publica en la guía.

Los números de cuenta y los titulares están en `backend/app/semilla.py`, que también da de baja las cuentas retiradas (`CUENTAS_RETIRADAS`) mientras no tengan movimientos.

Para dejar la base exactamente como la semilla recién cargada (sin transacciones ni movimientos, con los saldos iniciales y los folios desde `OP-AAAA-000001`), usa el reinicio. Borra todo el historial, así que haz un respaldo antes:

```bash
docker compose run --rm migraciones python -m app.reinicio --confirmar
```

## Colección de Postman

`postman/` tiene una colección con un request por escenario (aprobadas por tipo, R01–R06, folio repetido y JSON inválido) y dos entornos: local y producción. Usa las cuentas de RES de la semilla y genera folios nuevos en cada corrida, así que se puede repetir sin limpiar la base.

```bash
npx newman run postman/banco.postman_collection.json -e postman/local.postman_environment.json
```

También se puede importar en Postman y elegir el entorno.

## Desarrollo y pruebas

### Backend y guía de integración

Requisitos: Python 3.15 y [uv](https://docs.astral.sh/uv/).

```bash
cd backend
uv sync
uv run ruff check . && uv run ruff format --check .
uv run pytest
```

Las pruebas de integración usan el Postgres del stack local, así que antes tiene que estar corriendo con `docker compose up -d`. Se conectan a la base indicada en `URL_BD_PRUEBAS`, cuyo nombre tiene que terminar en `_pruebas`.

**Esa base se borra y se vuelve a crear en cada ejecución.** Para correr solo las pruebas que no necesitan base de datos:

```bash
cd backend && uv run pytest tests/unitarias
```

Para construir la guía de integración desde la raíz:

```bash
uv run --project backend --group docs mkdocs build --strict
```

### Frontend

Requisitos: Node 24+ y `pnpm` 12.18.0. Con el stack local levantado (`docker compose up -d`), `vite` reenvía `/api/*`, `/docs`, `/redoc` y `/openapi.json` a `http://localhost:${PUERTO_LOCAL:-8080}`.

```bash
cd frontend
pnpm install --frozen-lockfile
pnpm dev
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

## Estructura

```
backend/
  app/
    api/           endpoints HTTP
    servicios/     reglas R01–R06, flujo de transacciones, ajustes de ventanilla y consulta de movimientos
    repositorios/  acceso a cuentas, movimientos y transacciones
    esquemas.py    SolTransf, EdoTransf, SolicitudAjuste, consultas de bitácora, resumen, cuentas y movimientos, y Error
    semilla.py     cuentas de prueba
  alembic/         migraciones
  tests/           pruebas unitarias y de integración
frontend/
  src/
    api/           cliente HTTP tipado
    components/    layout Concierge, bitácora, panel, cuentas, movimientos, ventanilla y formatos FR06-03/FR06-04
    composables/   tema claro/oscuro, ventanilla y consultas de cada vista
    lib/           formateo MXN/Hermosillo, series, exportación CSV y PDF vectorial
    pages/         Bitácora, Panel, Cuentas, Estado de cuenta, Libro de movimientos y Ventanilla
  tests/           pruebas unitarias en Vitest
guia/              documentación de integración (MkDocs)
nginx/             configuración local y de producción (SPA + API)
postman/           colección y entornos de Postman / Newman
```

## Estado

El servicio está en producción en https://banco-smr.kodicx.dev (el contrato, en [`/docs`](https://banco-smr.kodicx.dev/docs)). Para probarlo desde Postman, importa la colección y elige el entorno de producción.

Cada merge a `main` se despliega solo: el CI corre las pruebas y, si pasan, un workflow despliega en el servidor. La colección de Postman queda disponible para correrse manualmente cuando se necesite.

- **Fase 1:** el servicio de la API. Terminada.
- **Fase 2:** CI/CD, producción y pruebas de interconectividad. Terminada; falta la revisión de la docente.
- **Fase 3:** junto con los demás equipos. Ya están la bitácora, el panel de integración, las cuentas, el estado de cuenta, el libro de movimientos y la ventanilla administrativa con clave Bearer; falta la autenticación de sesiones de usuario.
