# JavaScript

Un cliente para **Node.js 18 o superior**, con el `fetch` que ya trae Node (no necesitas instalar nada). Funciona igual en Express, NestJS o Next.js, siempre que corra en el servidor.

!!! warning "No lo llames desde el navegador"
    El Banco no acepta peticiones de páginas web de otros dominios (CORS). Tu frontend le pide el pago a tu backend, y tu backend llama al Banco.

```js title="banco.js"
const URL_BANCO = "https://banco-smr.kodicx.dev/api/transacciones";
const SISTEMA = "SRE";

export function nuevoFolio(consecutivo) {
  const anio = new Date().getFullYear();
  return `${SISTEMA}-${anio}-${String(consecutivo).padStart(6, "0")}`;
}

export function armarSolicitud({
  folio,
  cuentaOrigen,
  titularOrigen,
  importe,
  cuentaDestino = null,
  concepto = null,
}) {
  return {
    folio_solicitud: folio,
    sistema_solicitante: SISTEMA,
    fecha_hora: new Date().toISOString(),
    cuenta_origen: cuentaOrigen,
    cuenta_destino: cuentaDestino,
    titular_origen: titularOrigen,
    importe: Math.round(importe * 100) / 100,
    concepto,
  };
}

const esperar = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

// Devuelve el comprobante (EdoTransf). Reintenta con el mismo folio, así que no cobra dos veces.
export async function enviarTransaccion(solicitud, intentos = 4) {
  for (let intento = 0; intento < intentos; intento++) {
    try {
      const respuesta = await fetch(URL_BANCO, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(solicitud),
        signal: AbortSignal.timeout(30_000),
      });
      if (respuesta.ok) return await respuesta.json();
      if (![429, 503].includes(respuesta.status)) {
        throw new Error(`El Banco respondió ${respuesta.status}: ${await respuesta.text()}`);
      }
    } catch (error) {
      const sinRespuesta = error.name === "TimeoutError" || error instanceof TypeError;
      if (!sinRespuesta) throw error;
    }
    if (intento < intentos - 1) await esperar(2 ** intento * 1000);
  }
  throw new Error(
    `El Banco no respondió; reintenta más tarde con el folio ${solicitud.folio_solicitud}.`,
  );
}
```

## Cómo usarlo

```js
import { armarSolicitud, enviarTransaccion, nuevoFolio } from "./banco.js";

const solicitud = armarSolicitud({
  folio: nuevoFolio(42), // tu consecutivo persistente
  cuentaOrigen: "8853016247",
  cuentaDestino: "4418720593",
  titularOrigen: "Jesús Ángel Flores Brockman",
  importe: 845.5,
  concepto: "Consumo mesa 12, ticket 3391",
});
const comprobante = await enviarTransaccion(solicitud);

if (comprobante.estatus === "APROBADA") {
  console.log("Pagado:", comprobante.folio_operacion);
} else {
  console.log("Rechazado:", comprobante.codigo_rechazo);
}
```

## Por qué está hecho así

- **`Math.round(importe * 100) / 100`** deja el importe en centavos. Sin eso, una suma como `0.1 + 0.2` manda `0.30000000000000004` y es R06.
- **`fecha_hora` va en UTC** (`toISOString()` termina en `Z`). El Banco la convierte a hora de Hermosillo, así que no hace falta calcular el `-07:00`.
- **Las cuentas son texto**. Si las lees de una base de datos como número, conviértelas con `String(...)` y cuida los ceros a la izquierda.
- **Solo reintenta lo que se puede reintentar**: timeout, red caída (`TypeError` en `fetch`), 429 y 503, con el mismo cuerpo y el mismo folio. Un 400 lanza error de inmediato.
- **Un rechazo no es un error**: llega como comprobante con `estatus` `RECHAZADA`.
