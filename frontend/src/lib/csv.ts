import type { ResumenTransaccion } from "@/api/transacciones";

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

const PREFIJO_FORMULA_RE = /^(?:[=+\-@\t\r\n]|[\s\u00A0]+[=+\-@])/;

function sanitizarYEscaparCelda(valor: string | number | null | undefined): string {
  if (valor === null || valor === undefined) return "";

  let texto = typeof valor === "number" ? valor.toFixed(2) : String(valor);
  if (PREFIJO_FORMULA_RE.test(texto)) {
    texto = `'${texto}`;
  }

  if (/[",\r\n]/.test(texto)) {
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
