import type { jsPDF } from "jspdf";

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
  construirPdfListadoApaisado,
  descargadorPdf,
  type ColumnaTablaApaisada,
  type PosicionListado,
} from "@/lib/pdf/base";

export const ANCHO_TABLA_MOVIMIENTOS = 255;

export const COLUMNAS_MOVIMIENTOS: readonly ColumnaTablaApaisada<MovimientoLibro>[] = [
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

export function construirPdfMovimientos(
  movimientos: readonly MovimientoLibro[],
  filtros: FiltrosMovimientos,
  fechaGeneracion: Date = new Date(),
  posicion?: PosicionListado,
): jsPDF {
  return construirPdfListadoApaisado({
    subtitulo: "Libro de Movimientos (Solo lectura)",
    resumenFiltros: resumirFiltrosMovimientos(filtros),
    filas: movimientos,
    columnas: COLUMNAS_MOVIMIENTOS,
    fechaGeneracion,
    posicion,
    anchoTabla: ANCHO_TABLA_MOVIMIENTOS,
    tamanoFuenteFila: 7.2,
  });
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
