import { jsPDF } from "jspdf";

import { formatearFechaHoraTabla } from "@/lib/formato";

export interface PosicionListado {
  total: number;
  paginaActual: number;
  totalPaginas: number;
}

export interface ColumnaTablaApaisada<T> {
  titulo: string;
  ancho: number;
  alineacion?: "left" | "right";
  obtenerValor: (item: T) => string;
}

export interface OpcionesPdfListadoApaisado<T> {
  subtitulo: string;
  resumenFiltros: string;
  filas: readonly T[];
  columnas: readonly ColumnaTablaApaisada<T>[];
  fechaGeneracion?: Date;
  posicion?: PosicionListado;
  anchoTabla?: number;
  tamanoFuenteFila?: number;
}

export const descargadorPdf = {
  guardar(doc: jsPDF, nombreArchivo: string): void {
    doc.save(nombreArchivo);
  },
};

export function describirRegistros(totalFilas: number, posicion?: PosicionListado): string {
  if (!posicion) return `Registros exportados: ${totalFilas}`;
  const { total, paginaActual, totalPaginas } = posicion;
  const pagina = `Página ${paginaActual} de ${totalPaginas} del listado`;
  return `Registros exportados: ${totalFilas} de ${total} · ${pagina}`;
}

export function ajustarTextoUnaLinea(doc: jsPDF, texto: string, anchoMaximo: number): string {
  const unaLinea = texto.replace(/[\r\n]+/g, " ");
  if (doc.getTextWidth(unaLinea) <= anchoMaximo) return unaLinea;
  let recorte = unaLinea;
  while (recorte.length > 1 && doc.getTextWidth(`${recorte}…`) > anchoMaximo) {
    recorte = recorte.slice(0, -1);
  }
  return `${recorte}…`;
}

export function numerarPaginas(doc: jsPDF, anchoPagina: number, margenX: number, yPie: number): void {
  const totalPaginas = doc.getNumberOfPages();
  for (let pagina = 1; pagina <= totalPaginas; pagina += 1) {
    doc.setPage(pagina);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(113, 113, 122);
    doc.text(`Página ${pagina} de ${totalPaginas}`, anchoPagina - margenX, yPie, { align: "right" });
  }
}

function dibujarEncabezadoListadoApaisado<T>(
  doc: jsPDF,
  opciones: OpcionesPdfListadoApaisado<T>,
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
  doc.text(opciones.subtitulo, margenX, 19.5);

  doc.setFontSize(8.5);
  doc.setTextColor(99, 99, 107);
  const generado = formatearFechaHoraTabla(fechaGeneracion.toISOString());
  doc.text(
    `Generado: ${generado} · ${describirRegistros(opciones.filas.length, opciones.posicion)}`,
    279.4 - margenX,
    14,
    { align: "right" },
  );
  const lineaFiltros = ajustarTextoUnaLinea(doc, `Filtros: ${opciones.resumenFiltros}`, 145);
  doc.text(lineaFiltros, 279.4 - margenX, 19.5, { align: "right" });

  doc.setDrawColor(212, 212, 216);
  doc.line(margenX, 23, margenX + anchoUtil, 23);

  return 28;
}

function dibujarCabeceraTablaApaisada<T>(
  doc: jsPDF,
  y: number,
  columnas: readonly ColumnaTablaApaisada<T>[],
  anchoTabla: number,
): number {
  const margenX = 12;
  const alto = 7;

  doc.setFillColor(244, 244, 245);
  doc.rect(margenX, y, anchoTabla, alto, "F");
  doc.setDrawColor(212, 212, 216);
  doc.rect(margenX, y, anchoTabla, alto, "S");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(63, 63, 70);

  let x = margenX;
  for (const col of columnas) {
    const xTexto = col.alineacion === "right" ? x + col.ancho - 1.5 : x + 1.5;
    doc.text(col.titulo, xTexto, y + 4.7, {
      align: col.alineacion ?? "left",
      maxWidth: col.ancho - 3,
    });
    x += col.ancho;
  }

  return y + alto;
}

function iniciarPaginaListadoApaisado<T>(
  doc: jsPDF,
  opciones: OpcionesPdfListadoApaisado<T>,
  fechaGeneracion: Date,
  anchoTabla: number,
  tamanoFuenteFila: number,
): number {
  const yInicio = dibujarEncabezadoListadoApaisado(doc, opciones, fechaGeneracion);
  const yFilas = dibujarCabeceraTablaApaisada(doc, yInicio, opciones.columnas, anchoTabla);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(tamanoFuenteFila);
  return yFilas;
}

export function construirPdfListadoApaisado<T>(opciones: OpcionesPdfListadoApaisado<T>): jsPDF {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "letter" });
  const margenX = 12;
  const limiteInferiorY = 198;
  const altoFila = 6.5;
  const anchoTabla = opciones.anchoTabla ?? 255;
  const fechaGeneracion = opciones.fechaGeneracion ?? new Date();
  const tamanoFuenteFila = opciones.tamanoFuenteFila ?? 7.3;

  let y = iniciarPaginaListadoApaisado(
    doc,
    opciones,
    fechaGeneracion,
    anchoTabla,
    tamanoFuenteFila,
  );

  for (let idx = 0; idx < opciones.filas.length; idx += 1) {
    if (y + altoFila > limiteInferiorY) {
      doc.addPage("letter", "landscape");
      y = iniciarPaginaListadoApaisado(
        doc,
        opciones,
        fechaGeneracion,
        anchoTabla,
        tamanoFuenteFila,
      );
    }

    const item = opciones.filas[idx];
    if (idx % 2 === 1) {
      doc.setFillColor(250, 250, 250);
      doc.rect(margenX, y, anchoTabla, altoFila, "F");
    }

    doc.setDrawColor(228, 228, 231);
    doc.line(margenX, y + altoFila, margenX + anchoTabla, y + altoFila);
    doc.setTextColor(24, 24, 27);

    let x = margenX;
    for (const col of opciones.columnas) {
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

export function dibujarLogoSierraMadreVector(doc: jsPDF, x: number, y: number): void {
  doc.setDrawColor(126, 101, 64);
  doc.setFillColor(246, 240, 230);
  doc.setLineWidth(0.4);
  doc.triangle(x + 1, y + 10, x + 7.5, y + 2, x + 13, y + 10, "FD");
  doc.triangle(x + 9, y + 10, x + 14.5, y + 3.5, x + 21, y + 10, "FD");

  doc.setDrawColor(184, 155, 106);
  doc.line(x + 1, y + 11.5, x + 21, y + 11.5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(24, 24, 27);
  doc.text("SIERRA MADRE", x + 23.5, y + 6);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  doc.setTextColor(99, 99, 107);
  doc.text("HOTEL RESORT", x + 23.5, y + 9.8);
}

export function dibujarCabeceraFormato(
  doc: jsPDF,
  tituloFormato: string,
  codigoFormato: string,
  margenX: number,
  anchoTotal: number,
  y: number,
): number {
  const alto = 22;
  const anchoIzquierdo = anchoTotal - 56;

  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, 215.9, 279.4, "F");

  doc.setDrawColor(161, 161, 170);
  doc.setLineWidth(0.35);
  doc.rect(margenX, y, anchoIzquierdo, alto, "S");
  doc.setFillColor(250, 250, 250);
  doc.rect(margenX + anchoIzquierdo, y, 56, alto, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(82, 82, 91);
  doc.text("SIERRA MADRE HOTEL RESORT – BANCO", margenX + 3.5, y + 6.5);

  doc.setFontSize(12);
  doc.setTextColor(24, 24, 27);
  doc.text(tituloFormato, margenX + 3.5, y + 13);

  doc.setFont("courier", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(126, 101, 64);
  doc.text(`CÓDIGO: ${codigoFormato}`, margenX + 3.5, y + 18.5);

  dibujarLogoSierraMadreVector(doc, margenX + anchoIzquierdo + 4, y + 5);

  return y + alto;
}

export function dibujarBandaSeccion(
  doc: jsPDF,
  titulo: string,
  margenX: number,
  anchoTotal: number,
  y: number,
): number {
  const alto = 7;
  doc.setFillColor(240, 240, 242);
  doc.setDrawColor(161, 161, 170);
  doc.rect(margenX, y, anchoTotal, alto, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(63, 63, 70);
  doc.text(titulo, margenX + 3.5, y + 4.8);
  return y + alto;
}

export function calcularAltoCeldaDato(
  doc: jsPDF,
  valor: string,
  ancho: number,
  altoMinimo: number,
): number {
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  const lineas = doc.splitTextToSize(valor, ancho - 7);
  return Math.max(altoMinimo, 6.5 + lineas.length * 4);
}

export function dibujarCeldaDato(
  doc: jsPDF,
  x: number,
  y: number,
  ancho: number,
  alto: number,
  etiqueta: string,
  valor: string,
): void {
  doc.setDrawColor(161, 161, 170);
  doc.rect(x, y, ancho, alto, "S");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(99, 99, 107);
  doc.text(etiqueta, x + 3.5, y + 4.6);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(24, 24, 27);
  doc.text(doc.splitTextToSize(valor, ancho - 7), x + 3.5, y + 9.8);
}

export function dibujarParCeldas(
  doc: jsPDF,
  x: number,
  y: number,
  anchoCelda: number,
  alto: number,
  izquierda: readonly [string, string],
  derecha: readonly [string, string],
): number {
  dibujarCeldaDato(doc, x, y, anchoCelda, alto, izquierda[0], izquierda[1]);
  dibujarCeldaDato(doc, x + anchoCelda, y, anchoCelda, alto, derecha[0], derecha[1]);
  return y + alto;
}

export function dibujarFilaColumnas(
  doc: jsPDF,
  x: number,
  y: number,
  anchos: readonly number[],
  textos: readonly string[],
  yTexto: number,
): void {
  let cursorX = x;
  for (let i = 0; i < textos.length; i += 1) {
    const alineacion = i >= 2 ? "right" : "left";
    const xTexto = alineacion === "right" ? cursorX + anchos[i] - 3 : cursorX + 3;
    doc.text(textos[i], xTexto, y + yTexto, { align: alineacion });
    cursorX += anchos[i];
  }
}

export function dibujarCasillasFila(
  doc: jsPDF,
  x: number,
  y: number,
  ancho: number,
  alto: number,
  etiqueta: string,
  opciones: { etiqueta: string; marcada: boolean }[],
): void {
  doc.setDrawColor(161, 161, 170);
  doc.rect(x, y, ancho, alto, "S");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(99, 99, 107);
  doc.text(etiqueta, x + 3.5, y + 4.6);

  let cursorX = x + 3.5;
  const cajaY = y + 6.8;

  for (const opcion of opciones) {
    doc.setDrawColor(63, 63, 70);
    doc.setFillColor(
      opcion.marcada ? 24 : 255,
      opcion.marcada ? 24 : 255,
      opcion.marcada ? 27 : 255,
    );
    doc.rect(cursorX, cajaY, 3.6, 3.6, opcion.marcada ? "FD" : "S");

    if (opcion.marcada) {
      doc.setDrawColor(255, 255, 255);
      doc.setLineWidth(0.5);
      doc.line(cursorX + 0.7, cajaY + 1.9, cursorX + 1.5, cajaY + 2.8);
      doc.line(cursorX + 1.5, cajaY + 2.8, cursorX + 3, cajaY + 0.9);
      doc.setLineWidth(0.35);
    }

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.8);
    doc.setTextColor(24, 24, 27);
    doc.text(opcion.etiqueta, cursorX + 5.2, y + 9.7);
    cursorX += Math.max(32, doc.getTextWidth(opcion.etiqueta) + 14);
  }
}
