import { jsPDF } from "jspdf";

import type { DetalleTransaccion } from "@/api/transacciones";
import {
  etiquetaOrigen,
  etiquetaTipoMovimiento,
  formatearFechaSolo,
  formatearHoraSolo,
  formatearImporte,
} from "@/lib/formato";
import {
  calcularAltoCeldaDato,
  descargadorPdf,
  dibujarBandaSeccion,
  dibujarCabeceraFormato,
  dibujarCasillasFila,
  dibujarCeldaDato,
  dibujarFilaColumnas,
  dibujarParCeldas,
} from "@/lib/pdf/base";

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
    [
      "SISTEMA SOLICITANTE:",
      detalle.sistema_solicitante ? etiquetaOrigen(detalle.sistema_solicitante) : "—",
    ],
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
