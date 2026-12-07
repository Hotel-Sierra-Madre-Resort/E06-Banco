import type { LocationQuery } from "vue-router";

import {
  escribirPaginacion,
  leerFolioOperacion,
  leerPaginacion,
  leerRangoFechas,
  primerValor,
  serializarQueryCanonica,
  type TamanoPagina,
} from "@/lib/queryBitacora";
import { calcularRangoDias } from "@/lib/series";

export const LIMITE_MOVIMIENTOS_DEFECTO: TamanoPagina = 25;

export interface EstadoCuentaDetalleUrl {
  desde: string;
  hasta: string;
  todo: boolean;
  limite: TamanoPagina;
  desplazamiento: number;
  folio: string | null;
}

export function leerEstadoCuentaDesdeQuery(query: LocationQuery): EstadoCuentaDetalleUrl {
  const todo = primerValor(query.todo) === "1";
  let { desde, hasta } = leerRangoFechas(query);
  if (todo) {
    desde = "";
    hasta = "";
  } else if (!desde && !hasta) {
    const porDefecto = calcularRangoDias(30);
    desde = porDefecto.desde;
    hasta = porDefecto.hasta;
  }

  return {
    desde,
    hasta,
    todo,
    ...leerPaginacion(query, LIMITE_MOVIMIENTOS_DEFECTO),
    folio: leerFolioOperacion(query),
  };
}

export function construirQueryEstadoCuenta(
  estado: EstadoCuentaDetalleUrl,
): Record<string, string> {
  const query: Record<string, string> = {};
  if (estado.todo) {
    query.todo = "1";
  } else {
    if (estado.desde) query.desde = estado.desde;
    if (estado.hasta) query.hasta = estado.hasta;
  }
  escribirPaginacion(query, estado, LIMITE_MOVIMIENTOS_DEFECTO);
  if (estado.folio) query.folio = estado.folio;
  return query;
}

export function claveConsultaEstadoCuenta(estado: EstadoCuentaDetalleUrl): string {
  return serializarQueryCanonica(construirQueryEstadoCuenta({ ...estado, folio: null }));
}
