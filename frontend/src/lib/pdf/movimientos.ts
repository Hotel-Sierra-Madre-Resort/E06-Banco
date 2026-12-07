import { jsPDF } from "jspdf";

import type { FiltrosMovimientos, MovimientoLibro } from "@/api/movimientos";
import {
  etiquetaCargoAbono,
  etiquetaOrigen,
  etiquetaTipoOperacion,
  formatearCargo,
  formatearFechaArchivo,
  formatearFechaHoraTabla,
  formatearImporte,
} from "@/lib/formato";
import {
  ajustarTextoUnaLinea,
  descargadorPdf,
  describirRegistros,
  numerarPaginas,
  type PosicionListado,
} from "@/lib/pdf/base";

interface ColumnaMovimientoLibroPdf {
  titulo: string;
  ancho: number;
  alineacion?: "left" | "right";
  obtenerValor: (item: MovimientoLibro) => string;
}

export const ANCHO_TABLA_MOVIMIENTOS = 255;

export const COLUMNAS_MOVIMIENTOS: readonly ColumnaMovimientoLibroPdf[] = [
  {
    titulo: "Fecha",
    ancho: 26,
    obtenerValor: (item) => formatearFechaHoraTabla(item.fecha_hora),
  },
  {
    titulo: "Folio",
    ancho: 25,
    obtenerValor: (item) => item.folio_operacion,
  },
  {
    titulo: "Cuenta",
    ancho: 22,
    obtenerValor: (item) => item.numero_cuenta,
  },
  {
    titulo: "Titular",
    ancho: 34,
    obtenerValor: (item) => item.titular,
  },
  {
    titulo: "Operación",
    ancho: 21,
    obtenerValor: (item) => etiquetaTipoOperacion(item.tipo_operacion),
  },
  {
    titulo: "Concepto",
    ancho: 39,
    obtenerValor: (item) => item.concepto ?? "—",
  },
  {
    titulo: "Sist.",
    ancho: 14,
    obtenerValor: (item) =>
      item.sistema_solicitante ? etiquetaOrigen(item.sistema_solicitante) : "—",
  },
  {
    titulo: "Cargo",
    ancho: 24,
    alineacion: "right",
    obtenerValor: (item) => (item.tipo_movimiento === "RETIRO" ? formatearCargo(item.importe) : ""),
  },
  {
    titulo: "Abono",
    ancho: 24,
    alineacion: "right",
    obtenerValor: (item) =>
      item.tipo_movimiento === "DEPOSITO" ? formatearImporte(item.importe) : "",
  },
  {
    titulo: "Saldo",
    ancho: 26,
    alineacion: "right",
    obtenerValor: (item) => formatearImporte(item.saldo_resultante),
  },
];

export function resumirFiltrosMovimientos(filtros: FiltrosMovimientos): string {
  const activos: string[] = [];
  if (filtros.q?.trim()) activos.push(`Búsqueda: "${filtros.q.trim()}"`);
  if (filtros.numero_cuenta?.trim()) activos.push(`Cuenta: ${filtros.numero_cuenta.trim()}`);
  if (filtros.tipo_movimiento) {
    activos.push(`Movimiento: ${etiquetaCargoAbono(filtros.tipo_movimiento)}`);
  }
  if (filtros.tipo_operacion) {
    activos.push(`Operación: ${etiquetaTipoOperacion(filtros.tipo_operacion)}`);
  }
  if (filtros.sistema_solicitante) {
    activos.push(`Sistema: ${etiquetaOrigen(filtros.sistema_solicitante)}`);
  }
  if (filtros.desde) activos.push(`Desde: ${filtros.desde}`);
  if (filtros.hasta) activos.push(`Hasta: ${filtros.hasta}`);
  return activos.length > 0 ? activos.join(" · ") : "Sin filtros aplicados";
}

function dibujarEncabezadoMovimientos(
  doc: jsPDF,
  filtros: FiltrosMovimientos,
  totalFilas: number,
  fechaGeneracion: Date,
  posicion?: PosicionListado,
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
  doc.text("Libro de Movimientos (Solo lectura)", margenX, 19.5);

  doc.setFontSize(8.5);
  doc.setTextColor(99, 99, 107);
  const generado = formatearFechaHoraTabla(fechaGeneracion.toISOString());
  doc.text(
    `Generado: ${generado} · ${describirRegistros(totalFilas, posicion)}`,
    279.4 - margenX,
    14,
    { align: "right" },
  );
  const lineaFiltros = ajustarTextoUnaLinea(
    doc,
    `Filtros: ${resumirFiltrosMovimientos(filtros)}`,
    145,
  );
  doc.text(lineaFiltros, 279.4 - margenX, 19.5, { align: "right" });

  doc.setDrawColor(212, 212, 216);
  doc.line(margenX, 23, margenX + anchoUtil, 23);

  return 28;
}

function dibujarCabeceraTabla(doc: jsPDF, y: number): number {
  const margenX = 12;
  const alto = 7;

  doc.setFillColor(244, 244, 245);
  doc.rect(margenX, y, ANCHO_TABLA_MOVIMIENTOS, alto, "F");
  doc.setDrawColor(212, 212, 216);
  doc.rect(margenX, y, ANCHO_TABLA_MOVIMIENTOS, alto, "S");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(63, 63, 70);

  let x = margenX;
  for (const col of COLUMNAS_MOVIMIENTOS) {
    const xTexto = col.alineacion === "right" ? x + col.ancho - 1.5 : x + 1.5;
    doc.text(col.titulo, xTexto, y + 4.7, {
      align: col.alineacion ?? "left",
      maxWidth: col.ancho - 3,
    });
    x += col.ancho;
  }

  return y + alto;
}

function iniciarPaginaMovimientos(
  doc: jsPDF,
  filtros: FiltrosMovimientos,
  totalFilas: number,
  fechaGeneracion: Date,
  posicion?: PosicionListado,
): number {
  const yInicio = dibujarEncabezadoMovimientos(doc, filtros, totalFilas, fechaGeneracion, posicion);
  const yFilas = dibujarCabeceraTabla(doc, yInicio);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.2);
  return yFilas;
}

export function construirPdfMovimientos(
  movimientos: readonly MovimientoLibro[],
  filtros: FiltrosMovimientos,
  fechaGeneracion: Date = new Date(),
  posicion?: PosicionListado,
): jsPDF {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "letter" });
  const margenX = 12;
  const limiteInferiorY = 198;
  const altoFila = 6.5;

  let y = iniciarPaginaMovimientos(doc, filtros, movimientos.length, fechaGeneracion, posicion);

  for (let idx = 0; idx < movimientos.length; idx += 1) {
    if (y + altoFila > limiteInferiorY) {
      doc.addPage("letter", "landscape");
      y = iniciarPaginaMovimientos(doc, filtros, movimientos.length, fechaGeneracion, posicion);
    }

    const item = movimientos[idx];
    if (idx % 2 === 1) {
      doc.setFillColor(250, 250, 250);
      doc.rect(margenX, y, ANCHO_TABLA_MOVIMIENTOS, altoFila, "F");
    }

    doc.setDrawColor(228, 228, 231);
    doc.line(margenX, y + altoFila, margenX + ANCHO_TABLA_MOVIMIENTOS, y + altoFila);
    doc.setTextColor(24, 24, 27);

    let x = margenX;
    for (const col of COLUMNAS_MOVIMIENTOS) {
      const texto = ajustarTextoUnaLinea(doc, col.obtenerValor(item), col.ancho - 3);
      const xTexto = col.alineacion === "right" ? x + col.ancho - 1.5 : x + 1.5;
      doc.text(texto, xTexto, y + 4.4, { align: col.alineacion ?? "left" });
      x += col.ancho;
    }

    y += altoFila;
  }

  numerarPaginas(doc, 279.4, margenX, 207);

  return doc;
}

export function exportarMovimientosPdf(
  movimientos: readonly MovimientoLibro[],
  filtros: FiltrosMovimientos,
  fechaGeneracion: Date = new Date(),
  posicion?: PosicionListado,
): string {
  const nombreArchivo = `movimientos_${formatearFechaArchivo(fechaGeneracion)}.pdf`;
  const doc = construirPdfMovimientos(movimientos, filtros, fechaGeneracion, posicion);
  descargadorPdf.guardar(doc, nombreArchivo);
  return nombreArchivo;
}
