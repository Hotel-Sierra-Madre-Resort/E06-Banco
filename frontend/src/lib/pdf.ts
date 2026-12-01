import { jsPDF } from "jspdf";

import type { ResumenTransaccion } from "@/api/transacciones";
import type { EstadoFiltrosBitacora } from "@/composables/usarTransacciones";
import {
  etiquetaEstatus,
  etiquetaTipoOperacion,
  formatearFechaArchivo,
  formatearFechaHoraTabla,
  formatearImporte,
} from "@/lib/formato";

interface ColumnaTablaPdf {
  titulo: string;
  ancho: number;
  alineacion?: "left" | "right";
  obtenerValor: (item: ResumenTransaccion) => string;
}

const COLUMNAS_BITACORA: readonly ColumnaTablaPdf[] = [
  {
    titulo: "Folio operación",
    ancho: 28,
    obtenerValor: (item) => item.folio_operacion,
  },
  {
    titulo: "Folio solicitud",
    ancho: 30,
    obtenerValor: (item) => item.folio_solicitud ?? "—",
  },
  {
    titulo: "Sist.",
    ancho: 13,
    obtenerValor: (item) => item.sistema_solicitante ?? "—",
  },
  {
    titulo: "Tipo",
    ancho: 24,
    obtenerValor: (item) => etiquetaTipoOperacion(item.tipo_operacion),
  },
  {
    titulo: "Origen",
    ancho: 22,
    obtenerValor: (item) => item.cuenta_origen ?? "—",
  },
  {
    titulo: "Destino",
    ancho: 22,
    obtenerValor: (item) => item.cuenta_destino ?? "—",
  },
  {
    titulo: "Importe",
    ancho: 24,
    alineacion: "right",
    obtenerValor: (item) => formatearImporte(item.importe),
  },
  {
    titulo: "Estatus",
    ancho: 28,
    obtenerValor: (item) =>
      item.codigo_rechazo
        ? `${etiquetaEstatus(item.estatus)} · ${item.codigo_rechazo}`
        : etiquetaEstatus(item.estatus),
  },
  {
    titulo: "Fecha",
    ancho: 32,
    obtenerValor: (item) => formatearFechaHoraTabla(item.fecha_hora),
  },
  {
    titulo: "Concepto",
    ancho: 32,
    obtenerValor: (item) => item.concepto ?? "—",
  },
];

function resumirFiltrosActivos(filtros: EstadoFiltrosBitacora): string {
  const activos: string[] = [];
  if (filtros.q.trim()) activos.push(`Búsqueda: "${filtros.q.trim()}"`);
  if (filtros.estatus) activos.push(`Estatus: ${etiquetaEstatus(filtros.estatus)}`);
  if (filtros.tipo_operacion) {
    activos.push(`Tipo: ${etiquetaTipoOperacion(filtros.tipo_operacion)}`);
  }
  if (filtros.sistema_solicitante) activos.push(`Sistema: ${filtros.sistema_solicitante}`);
  return activos.length > 0 ? activos.join(" · ") : "Sin filtros aplicados";
}

function dibujarEncabezadoBitacora(
  doc: jsPDF,
  filtros: EstadoFiltrosBitacora,
  totalFilas: number,
  fechaGeneracion: Date,
): number {
  const margenX = 12;
  const anchoUtil = 279.4 - margenX * 2;

  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, 279.4, 215.9, "F");

  doc.setTextColor(24, 24, 27);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("SIERRA MADRE HOTEL RESORT – BANCO", margenX, 14);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text("Bitácora de Transacciones (IG 6.1 · Solo lectura)", margenX, 19.5);

  doc.setFontSize(8.5);
  doc.setTextColor(99, 99, 107);
  doc.text(
    `Generado: ${formatearFechaHoraTabla(fechaGeneracion.toISOString())} · Registros exportados: ${totalFilas}`,
    279.4 - margenX,
    14,
    { align: "right" },
  );
  doc.text(`Filtros: ${resumirFiltrosActivos(filtros)}`, 279.4 - margenX, 19.5, {
    align: "right",
    maxWidth: 145,
  });

  doc.setDrawColor(212, 212, 216);
  doc.line(margenX, 23, margenX + anchoUtil, 23);

  return 28;
}

function dibujarCabeceraTabla(doc: jsPDF, y: number): number {
  const margenX = 12;
  const alto = 7;

  doc.setFillColor(244, 244, 245);
  doc.rect(margenX, y, 255, alto, "F");
  doc.setDrawColor(212, 212, 216);
  doc.rect(margenX, y, 255, alto, "S");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(63, 63, 70);

  let x = margenX;
  for (const col of COLUMNAS_BITACORA) {
    const xTexto = col.alineacion === "right" ? x + col.ancho - 1.5 : x + 1.5;
    doc.text(col.titulo, xTexto, y + 4.7, {
      align: col.alineacion ?? "left",
      maxWidth: col.ancho - 3,
    });
    x += col.ancho;
  }

  return y + alto;
}

function ajustarTextoUnaLinea(doc: jsPDF, texto: string, anchoMaximo: number): string {
  if (doc.getTextWidth(texto) <= anchoMaximo) return texto;
  let recorte = texto;
  while (recorte.length > 1 && doc.getTextWidth(`${recorte}…`) > anchoMaximo) {
    recorte = recorte.slice(0, -1);
  }
  return `${recorte}…`;
}

export function construirPdfBitacora(
  transacciones: ResumenTransaccion[],
  filtros: EstadoFiltrosBitacora,
  fechaGeneracion: Date = new Date(),
): jsPDF {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "letter" });
  const margenX = 12;
  const limiteInferiorY = 198;
  const altoFila = 6.5;

  let y = dibujarEncabezadoBitacora(doc, filtros, transacciones.length, fechaGeneracion);
  y = dibujarCabeceraTabla(doc, y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.3);

  for (let idx = 0; idx < transacciones.length; idx += 1) {
    if (y + altoFila > limiteInferiorY) {
      doc.addPage("letter", "landscape");
      y = dibujarEncabezadoBitacora(doc, filtros, transacciones.length, fechaGeneracion);
      y = dibujarCabeceraTabla(doc, y);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.3);
    }

    const item = transacciones[idx];
    if (idx % 2 === 1) {
      doc.setFillColor(250, 250, 250);
      doc.rect(margenX, y, 255, altoFila, "F");
    }

    doc.setDrawColor(228, 228, 231);
    doc.line(margenX, y + altoFila, margenX + 255, y + altoFila);
    doc.setTextColor(24, 24, 27);

    let x = margenX;
    for (const col of COLUMNAS_BITACORA) {
      const texto = ajustarTextoUnaLinea(doc, col.obtenerValor(item), col.ancho - 3);
      const xTexto = col.alineacion === "right" ? x + col.ancho - 1.5 : x + 1.5;
      doc.text(texto, xTexto, y + 4.4, { align: col.alineacion ?? "left" });
      x += col.ancho;
    }

    y += altoFila;
  }

  const totalPaginas = doc.getNumberOfPages();
  for (let pagina = 1; pagina <= totalPaginas; pagina += 1) {
    doc.setPage(pagina);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(113, 113, 122);
    doc.text(`Página ${pagina} de ${totalPaginas}`, 279.4 - margenX, 207, { align: "right" });
  }

  return doc;
}

export const descargadorPdf = {
  guardar(doc: jsPDF, nombreArchivo: string): void {
    doc.save(nombreArchivo);
  },
};

export function exportarBitacoraPdf(
  transacciones: ResumenTransaccion[],
  filtros: EstadoFiltrosBitacora,
  fechaGeneracion: Date = new Date(),
): string {
  const nombreArchivo = `bitacora_transacciones_${formatearFechaArchivo(fechaGeneracion)}.pdf`;
  const doc = construirPdfBitacora(transacciones, filtros, fechaGeneracion);
  descargadorPdf.guardar(doc, nombreArchivo);
  return nombreArchivo;
}
