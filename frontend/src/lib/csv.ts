import type { MovimientoCuenta, ResumenCuenta } from "@/api/cuentas";
import type { MovimientoLibro } from "@/api/movimientos";
import type { ResumenTransaccion } from "@/api/transacciones";
import { formatearFechaArchivo } from "@/lib/formato";

const ENCABEZADOS_CSV = [
  "Folio de operación",
  "Folio de solicitud",
  "Fecha y hora",
  "Sistema",
  "Tipo de operación",
  "Cuenta origen",
  "Cuenta destino",
  "Importe",
  "Estatus",
  "Código de rechazo",
  "Concepto",
];

const PREFIJO_FORMULA_RE = /^(?:[\r\n]|[\s\u00A0]*[=+\-@])/;
const FORMULA_TRAS_LIMITE_RE = /([\r\n;,])(?=(?:[^\S\r\n]|")*[=+\-@])/g;

function sanitizarYEscaparCelda(valor: string | number | null | undefined): string {
  if (valor === null || valor === undefined) return "";
  if (typeof valor === "number") return valor.toFixed(2);

  // Al pegar en una hoja de cálculo, un tabulador parte la celda en columnas y cada línea de una
  // celda multilínea puede caer en su propia fila. En las regiones que separan con ';', la hoja
  // parte la fila en cada ';' sin respetar las comillas: lo que sigue también puede ser una celda.
  let texto = String(valor).replace(/\t/g, " ").replace(FORMULA_TRAS_LIMITE_RE, "$1'");
  if (PREFIJO_FORMULA_RE.test(texto)) {
    texto = `'${texto}`;
  }

  if (/[",;\r\n]/.test(texto)) {
    return `"${texto.replace(/"/g, '""')}"`;
  }

  return texto;
}

const ENCABEZADOS_CUENTAS_CSV = [
  "Número de cuenta",
  "Titular",
  "Tipo",
  "Sistema",
  "Estatus",
  "Saldo",
  "Fecha de apertura",
  "Último movimiento",
];

const ENCABEZADOS_MOVIMIENTOS_CSV = [
  "Fecha y hora",
  "Folio",
  "Operación",
  "Concepto",
  "Contraparte",
  "Sistema",
  "Cargo",
  "Abono",
  "Saldo resultante",
];

const ENCABEZADOS_LIBRO_MOVIMIENTOS_CSV = [
  "Fecha y hora",
  "Folio",
  "Cuenta",
  "Titular",
  "Operación",
  "Concepto",
  "Contraparte",
  "Sistema",
  "Cargo",
  "Abono",
  "Saldo resultante",
];

function construirTablaCsv(
  encabezados: readonly string[],
  filasDatos: readonly (readonly (string | number | null | undefined)[])[],
): string {
  const filas = [encabezados.join(",")];
  for (const fila of filasDatos) {
    filas.push(fila.map(sanitizarYEscaparCelda).join(","));
  }
  return filas.join("\r\n");
}

export function generarCsvTransacciones(transacciones: ResumenTransaccion[]): string {
  return construirTablaCsv(
    ENCABEZADOS_CSV,
    transacciones.map((item) => [
      item.folio_operacion,
      item.folio_solicitud,
      item.fecha_hora,
      item.sistema_solicitante,
      item.tipo_operacion,
      item.cuenta_origen,
      item.cuenta_destino,
      item.importe,
      item.estatus,
      item.codigo_rechazo,
      item.concepto,
    ]),
  );
}

export function generarCsvCuentas(cuentas: readonly ResumenCuenta[]): string {
  return construirTablaCsv(
    ENCABEZADOS_CUENTAS_CSV,
    cuentas.map((cuenta) => [
      cuenta.numero_cuenta,
      cuenta.titular,
      cuenta.tipo_cliente,
      cuenta.sistema ?? "Común",
      cuenta.estatus,
      cuenta.saldo,
      cuenta.fecha_apertura,
      cuenta.ultimo_movimiento,
    ]),
  );
}

export function generarCsvEstadoCuenta(movimientos: readonly MovimientoCuenta[]): string {
  return construirTablaCsv(
    ENCABEZADOS_MOVIMIENTOS_CSV,
    movimientos.map((mov) => [
      mov.fecha_hora,
      mov.folio_operacion,
      mov.tipo_operacion,
      mov.concepto,
      mov.contraparte,
      mov.sistema_solicitante,
      mov.tipo_movimiento === "RETIRO" ? mov.importe : null,
      mov.tipo_movimiento === "DEPOSITO" ? mov.importe : null,
      mov.saldo_resultante,
    ]),
  );
}

export function generarCsvMovimientos(movimientos: readonly MovimientoLibro[]): string {
  return construirTablaCsv(
    ENCABEZADOS_LIBRO_MOVIMIENTOS_CSV,
    movimientos.map((mov) => [
      mov.fecha_hora,
      mov.folio_operacion,
      mov.numero_cuenta,
      mov.titular,
      mov.tipo_operacion,
      mov.concepto,
      mov.contraparte,
      mov.sistema_solicitante,
      mov.tipo_movimiento === "RETIRO" ? mov.importe : null,
      mov.tipo_movimiento === "DEPOSITO" ? mov.importe : null,
      mov.saldo_resultante,
    ]),
  );
}

export async function copiarAlPortapapeles(texto: string): Promise<void> {
  if (!navigator.clipboard?.writeText) {
    throw new Error("El navegador no permite copiar al portapapeles en este contexto.");
  }
  await navigator.clipboard.writeText(texto);
}

export const descargadorCsv = {
  guardar(contenido: string, nombreArchivo: string): void {
    const blob = new Blob([contenido], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = nombreArchivo;
    enlace.style.display = "none";
    document.body.appendChild(enlace);
    try {
      enlace.click();
    } finally {
      document.body.removeChild(enlace);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  },
};

export function descargarCsvTransacciones(
  transacciones: ResumenTransaccion[],
  fechaReferencia: Date = new Date(),
): string {
  const nombreArchivo = `bitacora_transacciones_${formatearFechaArchivo(fechaReferencia)}.csv`;
  const contenido = `\uFEFF${generarCsvTransacciones(transacciones)}`;
  descargadorCsv.guardar(contenido, nombreArchivo);
  return nombreArchivo;
}

export function descargarCsvCuentas(
  cuentas: readonly ResumenCuenta[],
  fechaReferencia: Date = new Date(),
): string {
  const nombreArchivo = `cuentas_${formatearFechaArchivo(fechaReferencia)}.csv`;
  const contenido = `\uFEFF${generarCsvCuentas(cuentas)}`;
  descargadorCsv.guardar(contenido, nombreArchivo);
  return nombreArchivo;
}

export function descargarCsvEstadoCuenta(
  numeroCuenta: string,
  movimientos: readonly MovimientoCuenta[],
  fechaReferencia: Date = new Date(),
): string {
  const nombreArchivo = `estado_cuenta_${numeroCuenta}_${formatearFechaArchivo(fechaReferencia)}.csv`;
  const contenido = `\uFEFF${generarCsvEstadoCuenta(movimientos)}`;
  descargadorCsv.guardar(contenido, nombreArchivo);
  return nombreArchivo;
}

export function descargarCsvMovimientos(
  movimientos: readonly MovimientoLibro[],
  fechaReferencia: Date = new Date(),
): string {
  const nombreArchivo = `movimientos_${formatearFechaArchivo(fechaReferencia)}.csv`;
  const contenido = `\uFEFF${generarCsvMovimientos(movimientos)}`;
  descargadorCsv.guardar(contenido, nombreArchivo);
  return nombreArchivo;
}
