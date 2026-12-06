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

export function generarCsvTransacciones(transacciones: ResumenTransaccion[]): string {
  const filas = [ENCABEZADOS_CSV.join(",")];

  for (const item of transacciones) {
    const celdas = [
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
    ].map(sanitizarYEscaparCelda);

    filas.push(celdas.join(","));
  }

  return filas.join("\r\n");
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
