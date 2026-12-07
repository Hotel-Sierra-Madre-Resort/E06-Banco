import type { LocationQuery } from "vue-router";

import { leerRangoFechas, serializarQueryCanonica } from "@/lib/queryBitacora";

export interface EstadoPanelUrl {
  desde: string;
  hasta: string;
}

export function leerRangoPanelDesdeQuery(query: LocationQuery): EstadoPanelUrl {
  return leerRangoFechas(query);
}

export function construirQueryPanel(rango: EstadoPanelUrl): Record<string, string> {
  const query: Record<string, string> = {};
  if (rango.desde) query.desde = rango.desde;
  if (rango.hasta) query.hasta = rango.hasta;
  return query;
}

export function clavePanelQuery(rango: EstadoPanelUrl): string {
  return serializarQueryCanonica(construirQueryPanel(rango));
}
