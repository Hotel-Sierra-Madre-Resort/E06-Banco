import type { jsPDF } from "jspdf";

import type { FiltrosListado, ResumenTransaccion } from "@/api/transacciones";
import {
  etiquetaEstatus,
  etiquetaOrigen,
  etiquetaTipoOperacion,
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

const COLUMNAS_BITACORA: readonly ColumnaTablaApaisada<ResumenTransaccion>[] = [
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
    obtenerValor: (item) =>
      item.sistema_solicitante ? etiquetaOrigen(item.sistema_solicitante) : "—",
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

export function resumirFiltrosActivos(filtros: FiltrosListado): string {
  const activos: string[] = [];
  if (filtros.q?.trim()) activos.push(`Búsqueda: "${filtros.q.trim()}"`);
  if (filtros.estatus) activos.push(`Estatus: ${etiquetaEstatus(filtros.estatus)}`);
  if (filtros.codigo_rechazo) activos.push(`Código: ${filtros.codigo_rechazo}`);
  if (filtros.tipo_operacion) {
    activos.push(`Tipo: ${etiquetaTipoOperacion(filtros.tipo_operacion)}`);
  }
  if (filtros.sistema_solicitante) {
    activos.push(`Sistema: ${etiquetaOrigen(filtros.sistema_solicitante)}`);
  }
  if (filtros.desde) activos.push(`Desde: ${filtros.desde}`);
  if (filtros.hasta) activos.push(`Hasta: ${filtros.hasta}`);
  return activos.length > 0 ? activos.join(" · ") : "Sin filtros aplicados";
}

export function construirPdfBitacora(
  transacciones: ResumenTransaccion[],
  filtros: FiltrosListado,
  fechaGeneracion: Date = new Date(),
  posicion?: PosicionListado,
): jsPDF {
  return construirPdfListadoApaisado({
    subtitulo: "Bitácora de Transacciones (Solo lectura)",
    resumenFiltros: resumirFiltrosActivos(filtros),
    filas: transacciones,
    columnas: COLUMNAS_BITACORA,
    fechaGeneracion,
    posicion,
  });
}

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
