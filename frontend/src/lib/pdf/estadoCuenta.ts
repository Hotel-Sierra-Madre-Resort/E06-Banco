import { jsPDF } from "jspdf";

import type { DetalleCuenta, MovimientoCuenta, PeriodoEstadoCuenta } from "@/api/cuentas";
import {
  NOMBRES_SISTEMAS,
  etiquetaEstatusCuenta,
  etiquetaOrigen,
  etiquetaTipoCliente,
  etiquetaTipoOperacion,
  formatearCargo,
  formatearFechaArchivo,
  formatearFechaCalendario,
  formatearFechaHoraTabla,
  formatearImporte,
} from "@/lib/formato";
import {
  ajustarTextoUnaLinea,
  descargadorPdf,
  dibujarCeldaDato,
  dibujarLogoSierraMadreVector,
  dibujarParCeldas,
  numerarPaginas,
} from "@/lib/pdf/base";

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
    obtenerValor: (item) =>
      item.sistema_solicitante ? etiquetaOrigen(item.sistema_solicitante) : "—",
  },
  {
    titulo: "Cargo",
    ancho: 19,
    alineacion: "right",
    obtenerValor: (item) => (item.tipo_movimiento === "RETIRO" ? formatearCargo(item.importe) : ""),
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
  doc.text("Estado de cuenta (Solo lectura)", 215.9 - margenX, 14.5, { align: "right" });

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
    [
      "TIPO / ESTATUS:",
      `${etiquetaTipoCliente(cuenta.tipo_cliente)} · ${etiquetaEstatusCuenta(cuenta.estatus)}`,
    ],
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

  numerarPaginas(doc, 215.9, margenX, 271);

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
