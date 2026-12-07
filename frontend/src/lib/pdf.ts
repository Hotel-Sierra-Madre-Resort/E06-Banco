import { jsPDF } from "jspdf";

import type { DetalleCuenta, MovimientoCuenta, PeriodoEstadoCuenta } from "@/api/cuentas";
import type {
  DetalleTransaccion,
  FiltrosListado,
  ResumenTransaccion,
} from "@/api/transacciones";
import {
  NOMBRES_SISTEMAS,
  etiquetaEstatus,
  etiquetaEstatusCuenta,
  etiquetaTipoCliente,
  etiquetaTipoMovimiento,
  etiquetaTipoOperacion,
  formatearFechaArchivo,
  formatearFechaCalendario,
  formatearFechaHoraTabla,
  formatearFechaSolo,
  formatearHoraSolo,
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

export interface PosicionListado {
  total: number;
  paginaActual: number;
  totalPaginas: number;
}

function describirRegistros(totalFilas: number, posicion?: PosicionListado): string {
  if (!posicion) return `Registros exportados: ${totalFilas}`;
  const { total, paginaActual, totalPaginas } = posicion;
  const pagina = `Página ${paginaActual} de ${totalPaginas} del listado`;
  return `Registros exportados: ${totalFilas} de ${total} · ${pagina}`;
}

export function resumirFiltrosActivos(filtros: FiltrosListado): string {
  const activos: string[] = [];
  if (filtros.q?.trim()) activos.push(`Búsqueda: "${filtros.q.trim()}"`);
  if (filtros.estatus) activos.push(`Estatus: ${etiquetaEstatus(filtros.estatus)}`);
  if (filtros.codigo_rechazo) activos.push(`Código: ${filtros.codigo_rechazo}`);
  if (filtros.tipo_operacion) {
    activos.push(`Tipo: ${etiquetaTipoOperacion(filtros.tipo_operacion)}`);
  }
  if (filtros.sistema_solicitante) activos.push(`Sistema: ${filtros.sistema_solicitante}`);
  if (filtros.desde) activos.push(`Desde: ${filtros.desde}`);
  if (filtros.hasta) activos.push(`Hasta: ${filtros.hasta}`);
  return activos.length > 0 ? activos.join(" · ") : "Sin filtros aplicados";
}

function dibujarEncabezadoBitacora(
  doc: jsPDF,
  filtros: FiltrosListado,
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
  doc.text("Bitácora de Transacciones (IG 6.1 · Solo lectura)", margenX, 19.5);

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
    `Filtros: ${resumirFiltrosActivos(filtros)}`,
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
  const unaLinea = texto.replace(/[\r\n]+/g, " ");
  if (doc.getTextWidth(unaLinea) <= anchoMaximo) return unaLinea;
  let recorte = unaLinea;
  while (recorte.length > 1 && doc.getTextWidth(`${recorte}…`) > anchoMaximo) {
    recorte = recorte.slice(0, -1);
  }
  return `${recorte}…`;
}

function iniciarPaginaBitacora(
  doc: jsPDF,
  filtros: FiltrosListado,
  totalFilas: number,
  fechaGeneracion: Date,
  posicion?: PosicionListado,
): number {
  const yInicio = dibujarEncabezadoBitacora(doc, filtros, totalFilas, fechaGeneracion, posicion);
  const yFilas = dibujarCabeceraTabla(doc, yInicio);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.3);
  return yFilas;
}

export function construirPdfBitacora(
  transacciones: ResumenTransaccion[],
  filtros: FiltrosListado,
  fechaGeneracion: Date = new Date(),
  posicion?: PosicionListado,
): jsPDF {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "letter" });
  const margenX = 12;
  const limiteInferiorY = 198;
  const altoFila = 6.5;

  let y = iniciarPaginaBitacora(doc, filtros, transacciones.length, fechaGeneracion, posicion);

  for (let idx = 0; idx < transacciones.length; idx += 1) {
    if (y + altoFila > limiteInferiorY) {
      doc.addPage("letter", "landscape");
      y = iniciarPaginaBitacora(doc, filtros, transacciones.length, fechaGeneracion, posicion);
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
  filtros: FiltrosListado,
  fechaGeneracion: Date = new Date(),
  posicion?: PosicionListado,
): string {
  const nombreArchivo = `bitacora_transacciones_${formatearFechaArchivo(fechaGeneracion)}.pdf`;
  const doc = construirPdfBitacora(transacciones, filtros, fechaGeneracion, posicion);
  descargadorPdf.guardar(doc, nombreArchivo);
  return nombreArchivo;
}

function dibujarLogoSierraMadreVector(doc: jsPDF, x: number, y: number): void {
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

function dibujarCabeceraFormato(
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

function dibujarBandaSeccion(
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

function calcularAltoCeldaDato(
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

function dibujarCeldaDato(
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

function dibujarParCeldas(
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

function dibujarFilaColumnas(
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

function dibujarCasillasFila(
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
    doc.setFillColor(opcion.marcada ? 24 : 255, opcion.marcada ? 24 : 255, opcion.marcada ? 27 : 255);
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

function dibujarSeccionMovimientos(
  doc: jsPDF,
  detalle: DetalleTransaccion,
  margenX: number,
  anchoTotal: number,
  yInicial: number,
): void {
  let y = dibujarBandaSeccion(doc, "MOVIMIENTOS GENERADOS", margenX, anchoTotal, yInicial);

  if (detalle.movimientos.length === 0) {
    doc.setDrawColor(161, 161, 170);
    doc.rect(margenX, y, anchoTotal, 11, "S");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(99, 99, 107);
    doc.text(
      detalle.estatus === "RECHAZADA"
        ? "Sin movimientos: una transacción rechazada no genera movimientos."
        : "Sin movimientos registrados.",
      margenX + 3.5,
      y + 6.8,
    );
    return;
  }

  const anchos = [35, 50, 49, 49.9];
  doc.setFillColor(250, 250, 250);
  doc.rect(margenX, y, anchoTotal, 7, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.8);
  doc.setTextColor(63, 63, 70);
  dibujarFilaColumnas(
    doc,
    margenX,
    y,
    anchos,
    ["Tipo", "Cuenta", "Importe", "Saldo resultante"],
    4.7,
  );
  y += 7;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  for (const mov of detalle.movimientos) {
    doc.setDrawColor(212, 212, 216);
    doc.rect(margenX, y, anchoTotal, 7.5, "S");
    doc.setTextColor(24, 24, 27);
    dibujarFilaColumnas(
      doc,
      margenX,
      y,
      anchos,
      [
        etiquetaTipoMovimiento(mov.tipo_movimiento),
        mov.numero_cuenta,
        formatearImporte(mov.importe),
        formatearImporte(mov.saldo_resultante),
      ],
      5,
    );
    y += 7.5;
  }
}

export function construirPdfFR0604(detalle: DetalleTransaccion): jsPDF {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "letter" });
  const margenX = 16;
  const anchoTotal = 215.9 - margenX * 2;
  const mitad = anchoTotal / 2;
  const altoFila = 13;

  let y = dibujarCabeceraFormato(
    doc,
    "COMPROBANTE DE TRANSACCIÓN",
    "FR06-04",
    margenX,
    anchoTotal,
    18,
  );

  y = dibujarBandaSeccion(doc, "DATOS DE CONTROL", margenX, anchoTotal, y);
  y = dibujarParCeldas(
    doc,
    margenX,
    y,
    mitad,
    altoFila,
    ["FOLIO DE OPERACIÓN:", detalle.folio_operacion],
    ["FECHA:", formatearFechaSolo(detalle.fecha_hora)],
  );
  y = dibujarParCeldas(
    doc,
    margenX,
    y,
    mitad,
    altoFila,
    ["FOLIO DE SOLICITUD:", detalle.folio_solicitud ?? "—"],
    ["HORA:", formatearHoraSolo(detalle.fecha_hora)],
  );

  y = dibujarBandaSeccion(doc, "DETALLE DE LA OPERACIÓN", margenX, anchoTotal, y);
  dibujarCasillasFila(doc, margenX, y, anchoTotal, altoFila, "TIPO DE OPERACIÓN:", [
    { etiqueta: "Depósito", marcada: detalle.tipo_operacion === "DEPOSITO" },
    { etiqueta: "Retiro", marcada: detalle.tipo_operacion === "RETIRO" },
    { etiqueta: "Transferencia", marcada: detalle.tipo_operacion === "TRANSFERENCIA" },
  ]);
  y += altoFila;

  y = dibujarParCeldas(
    doc,
    margenX,
    y,
    mitad,
    altoFila,
    ["CUENTA ORIGEN:", detalle.cuenta_origen ?? "—"],
    ["CUENTA DESTINO:", detalle.cuenta_destino ?? "—"],
  );

  dibujarCeldaDato(
    doc,
    margenX,
    y,
    anchoTotal,
    altoFila,
    "IMPORTE:",
    formatearImporte(detalle.importe),
  );
  y += altoFila;

  y = dibujarBandaSeccion(doc, "RESULTADO DE LA OPERACIÓN", margenX, anchoTotal, y);
  dibujarCasillasFila(doc, margenX, y, mitad, altoFila, "ESTATUS:", [
    { etiqueta: "Aprobada", marcada: detalle.estatus === "APROBADA" },
    { etiqueta: "Rechazada", marcada: detalle.estatus === "RECHAZADA" },
  ]);
  dibujarCeldaDato(
    doc,
    margenX + mitad,
    y,
    mitad,
    altoFila,
    "CÓDIGO DE RECHAZO:",
    detalle.codigo_rechazo ?? "—",
  );
  y += altoFila;

  if (detalle.motivo_rechazo) {
    const altoMotivo = calcularAltoCeldaDato(doc, detalle.motivo_rechazo, anchoTotal, 14);
    dibujarCeldaDato(
      doc,
      margenX,
      y,
      anchoTotal,
      altoMotivo,
      "MOTIVO DE RECHAZO:",
      detalle.motivo_rechazo,
    );
    y += altoMotivo;
  }

  dibujarSeccionMovimientos(doc, detalle, margenX, anchoTotal, y + 6);
  return doc;
}

export function construirPdfFR0603(detalle: DetalleTransaccion): jsPDF {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "letter" });
  const margenX = 16;
  const anchoTotal = 215.9 - margenX * 2;
  const mitad = anchoTotal / 2;
  const altoFila = 13;

  let y = dibujarCabeceraFormato(
    doc,
    "SOLICITUD DE TRANSFERENCIA",
    "FR06-03",
    margenX,
    anchoTotal,
    18,
  );

  y = dibujarBandaSeccion(doc, "DATOS DE CONTROL", margenX, anchoTotal, y);
  y = dibujarParCeldas(
    doc,
    margenX,
    y,
    mitad,
    altoFila,
    ["No. FOLIO:", detalle.folio_solicitud ?? "—"],
    ["FECHA:", formatearFechaSolo(detalle.fecha_hora_solicitud)],
  );
  y = dibujarParCeldas(
    doc,
    margenX,
    y,
    mitad,
    altoFila,
    ["SISTEMA SOLICITANTE:", detalle.sistema_solicitante ?? "—"],
    ["HORA:", formatearHoraSolo(detalle.fecha_hora_solicitud)],
  );

  y = dibujarBandaSeccion(doc, "DATOS DE LA TRANSFERENCIA", margenX, anchoTotal, y);
  y = dibujarParCeldas(
    doc,
    margenX,
    y,
    mitad,
    altoFila,
    ["CUENTA ORIGEN:", detalle.cuenta_origen ?? "—"],
    ["CUENTA DESTINO:", detalle.cuenta_destino ?? "—"],
  );

  const titular = detalle.titular_origen ?? "—";
  const altoTitular = calcularAltoCeldaDato(doc, titular, anchoTotal, altoFila);
  dibujarCeldaDato(
    doc,
    margenX,
    y,
    anchoTotal,
    altoTitular,
    "TITULAR DE LA CUENTA ORIGEN:",
    titular,
  );
  y += altoTitular;

  const importe = formatearImporte(detalle.importe);
  const concepto = detalle.concepto ?? "—";
  const altoImporteConcepto = Math.max(
    calcularAltoCeldaDato(doc, importe, mitad, 16),
    calcularAltoCeldaDato(doc, concepto, mitad, 16),
  );
  dibujarParCeldas(
    doc,
    margenX,
    y,
    mitad,
    altoImporteConcepto,
    ["IMPORTE:", importe],
    ["CONCEPTO / REFERENCIA:", concepto],
  );

  return doc;
}

export function exportarFR0604Pdf(detalle: DetalleTransaccion): string {
  const nombreArchivo = `FR06-04_${detalle.folio_operacion}.pdf`;
  const doc = construirPdfFR0604(detalle);
  descargadorPdf.guardar(doc, nombreArchivo);
  return nombreArchivo;
}

export function exportarFR0603Pdf(detalle: DetalleTransaccion): string {
  const identificador = (detalle.folio_solicitud ?? detalle.folio_operacion).replace(
    /[^A-Za-z0-9_-]/g,
    "_",
  );
  const nombreArchivo = `FR06-03_${identificador}.pdf`;
  const doc = construirPdfFR0603(detalle);
  descargadorPdf.guardar(doc, nombreArchivo);
  return nombreArchivo;
}

interface ColumnaEstadoCuentaPdf {
  titulo: string;
  ancho: number;
  alineacion?: "left" | "right";
  obtenerValor: (item: MovimientoCuenta) => string;
}

export const ANCHO_TABLA_ESTADO_CUENTA = 191.9;

export const COLUMNAS_ESTADO_CUENTA: readonly ColumnaEstadoCuentaPdf[] = [
  {
    titulo: "Fecha",
    ancho: 27,
    obtenerValor: (item) => formatearFechaHoraTabla(item.fecha_hora),
  },
  {
    titulo: "Folio",
    ancho: 25,
    obtenerValor: (item) => item.folio_operacion,
  },
  {
    titulo: "Operación",
    ancho: 20,
    obtenerValor: (item) => etiquetaTipoOperacion(item.tipo_operacion),
  },
  {
    titulo: "Concepto",
    ancho: 30.9,
    obtenerValor: (item) => item.concepto ?? "—",
  },
  {
    titulo: "Contraparte",
    ancho: 20,
    obtenerValor: (item) => item.contraparte ?? "—",
  },
  {
    titulo: "Sist.",
    ancho: 11,
    obtenerValor: (item) => item.sistema_solicitante ?? "—",
  },
  {
    titulo: "Cargo",
    ancho: 19,
    alineacion: "right",
    obtenerValor: (item) => (item.tipo_movimiento === "RETIRO" ? formatearImporte(item.importe) : ""),
  },
  {
    titulo: "Abono",
    ancho: 19,
    alineacion: "right",
    obtenerValor: (item) =>
      item.tipo_movimiento === "DEPOSITO" ? formatearImporte(item.importe) : "",
  },
  {
    titulo: "Saldo",
    ancho: 20,
    alineacion: "right",
    obtenerValor: (item) => formatearImporte(item.saldo_resultante),
  },
];

function describirRangoPeriodo(periodo: PeriodoEstadoCuenta): string {
  if (periodo.desde && periodo.hasta) {
    return `Del ${formatearFechaCalendario(periodo.desde)} al ${formatearFechaCalendario(periodo.hasta)}`;
  }
  if (periodo.desde) return `Desde ${formatearFechaCalendario(periodo.desde)}`;
  if (periodo.hasta) return `Hasta ${formatearFechaCalendario(periodo.hasta)}`;
  return "Todo el historial";
}

function dibujarEncabezadoEstadoCuenta(
  doc: jsPDF,
  cuenta: DetalleCuenta,
  periodo: PeriodoEstadoCuenta,
  fechaGeneracion: Date,
): number {
  const margenX = 12;
  const anchoTotal = 215.9 - margenX * 2;

  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, 215.9, 279.4, "F");

  dibujarLogoSierraMadreVector(doc, margenX, 10);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(24, 24, 27);
  doc.text("Estado de cuenta (IG 6.4 · Solo lectura)", 215.9 - margenX, 14.5, { align: "right" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(99, 99, 107);
  doc.text(
    `Generado: ${formatearFechaHoraTabla(fechaGeneracion.toISOString())} · ${describirRangoPeriodo(periodo)}`,
    215.9 - margenX,
    20,
    { align: "right" },
  );

  doc.setDrawColor(212, 212, 216);
  doc.line(margenX, 24, margenX + anchoTotal, 24);

  const sistemaTexto = cuenta.sistema
    ? `${cuenta.sistema} · ${NOMBRES_SISTEMAS[cuenta.sistema]}`
    : "Común";
  let y = 27;
  y = dibujarParCeldas(
    doc,
    margenX,
    y,
    anchoTotal / 2,
    12,
    ["CUENTA:", cuenta.numero_cuenta],
    ["TITULAR:", ajustarTextoUnaLinea(doc, cuenta.titular, anchoTotal / 2 - 7)],
  );
  y = dibujarParCeldas(
    doc,
    margenX,
    y,
    anchoTotal / 2,
    12,
    ["TIPO / ESTATUS:", `${etiquetaTipoCliente(cuenta.tipo_cliente)} · ${etiquetaEstatusCuenta(cuenta.estatus)}`],
    ["SISTEMA:", ajustarTextoUnaLinea(doc, sistemaTexto, anchoTotal / 2 - 7)],
  );

  const anchoKpi = anchoTotal / 4;
  const kpis: readonly [string, string][] = [
    ["SALDO INICIAL", formatearImporte(periodo.saldo_inicial)],
    ["ABONOS (+)", formatearImporte(periodo.abonos)],
    ["CARGOS (-)", formatearImporte(periodo.cargos)],
    ["SALDO FINAL", formatearImporte(periodo.saldo_final)],
  ];
  y += 2;
  kpis.forEach(([etq, val], indice) => {
    dibujarCeldaDato(doc, margenX + indice * anchoKpi, y, anchoKpi, 13, etq, val);
  });

  return y + 17;
}

function dibujarEncabezadoContinuacionEstadoCuenta(
  doc: jsPDF,
  cuenta: DetalleCuenta,
  periodo: PeriodoEstadoCuenta,
): number {
  const margenX = 12;

  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, 215.9, 279.4, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(24, 24, 27);
  doc.text(
    `Estado de cuenta · ${cuenta.numero_cuenta} · ${ajustarTextoUnaLinea(doc, cuenta.titular, 90)}`,
    margenX,
    14,
  );

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(99, 99, 107);
  doc.text(describirRangoPeriodo(periodo), 215.9 - margenX, 14, { align: "right" });

  doc.setDrawColor(212, 212, 216);
  doc.line(margenX, 18, margenX + ANCHO_TABLA_ESTADO_CUENTA, 18);

  return 22;
}

function dibujarCabeceraMovimientosPdf(doc: jsPDF, y: number): number {
  const margenX = 12;
  const anchoTotal = ANCHO_TABLA_ESTADO_CUENTA;
  const alto = 7;

  doc.setFillColor(244, 244, 245);
  doc.rect(margenX, y, anchoTotal, alto, "F");
  doc.setDrawColor(212, 212, 216);
  doc.rect(margenX, y, anchoTotal, alto, "S");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.2);
  doc.setTextColor(63, 63, 70);

  let x = margenX;
  for (const col of COLUMNAS_ESTADO_CUENTA) {
    const xTexto = col.alineacion === "right" ? x + col.ancho - 1.2 : x + 1.2;
    doc.text(col.titulo, xTexto, y + 4.7, {
      align: col.alineacion ?? "left",
      maxWidth: col.ancho - 2.4,
    });
    x += col.ancho;
  }

  return y + alto;
}

export function construirPdfEstadoCuenta(
  cuenta: DetalleCuenta,
  periodo: PeriodoEstadoCuenta,
  movimientos: readonly MovimientoCuenta[],
  fechaGeneracion: Date = new Date(),
): jsPDF {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "letter" });
  const margenX = 12;
  const anchoTotal = ANCHO_TABLA_ESTADO_CUENTA;
  const limiteInferiorY = 260;
  const altoFila = 6.2;

  let y = dibujarEncabezadoEstadoCuenta(doc, cuenta, periodo, fechaGeneracion);
  y = dibujarCabeceraMovimientosPdf(doc, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);

  if (movimientos.length === 0) {
    doc.setTextColor(99, 99, 107);
    doc.text("Sin movimientos registrados en este periodo.", margenX + 2, y + 6);
  } else {
    for (let idx = 0; idx < movimientos.length; idx += 1) {
      if (y + altoFila > limiteInferiorY) {
        doc.addPage("letter", "portrait");
        y = dibujarEncabezadoContinuacionEstadoCuenta(doc, cuenta, periodo);
        y = dibujarCabeceraMovimientosPdf(doc, y);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
      }

      const mov = movimientos[idx];
      if (idx % 2 === 1) {
        doc.setFillColor(250, 250, 250);
        doc.rect(margenX, y, anchoTotal, altoFila, "F");
      }

      doc.setDrawColor(228, 228, 231);
      doc.line(margenX, y + altoFila, margenX + anchoTotal, y + altoFila);
      doc.setTextColor(24, 24, 27);

      let x = margenX;
      for (const col of COLUMNAS_ESTADO_CUENTA) {
        const texto = ajustarTextoUnaLinea(doc, col.obtenerValor(mov), col.ancho - 2.4);
        const xTexto = col.alineacion === "right" ? x + col.ancho - 1.2 : x + 1.2;
        doc.text(texto, xTexto, y + 4.3, { align: col.alineacion ?? "left" });
        x += col.ancho;
      }

      y += altoFila;
    }
  }

  const totalPaginas = doc.getNumberOfPages();
  for (let pagina = 1; pagina <= totalPaginas; pagina += 1) {
    doc.setPage(pagina);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(113, 113, 122);
    doc.text(`Página ${pagina} de ${totalPaginas}`, 215.9 - margenX, 271, { align: "right" });
  }

  return doc;
}

export function exportarEstadoCuentaPdf(
  cuenta: DetalleCuenta,
  periodo: PeriodoEstadoCuenta,
  movimientos: readonly MovimientoCuenta[],
  fechaGeneracion: Date = new Date(),
): string {
  const nombreArchivo = `estado_cuenta_${cuenta.numero_cuenta}_${formatearFechaArchivo(fechaGeneracion)}.pdf`;
  const doc = construirPdfEstadoCuenta(cuenta, periodo, movimientos, fechaGeneracion);
  descargadorPdf.guardar(doc, nombreArchivo);
  return nombreArchivo;
}
