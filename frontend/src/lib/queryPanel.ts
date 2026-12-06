import type { LocationQuery } from "vue-router";

import { fechaIsoValida, serializarQueryCanonica } from "@/lib/queryBitacora";

export interface EstadoPanelUrl {
  desde: string;
  hasta: string;
}

function primerValor(valor: LocationQuery[string]): string {
  if (Array.isArray(valor)) return typeof valor[0] === "string" ? valor[0] : "";
  return typeof valor === "string" ? valor : "";
}

export function leerRangoPanelDesdeQuery(query: LocationQuery): EstadoPanelUrl {
  const desde = fechaIsoValida(primerValor(query.desde));
  let hasta = fechaIsoValida(primerValor(query.hasta));
  if (desde && hasta && desde > hasta) {
    hasta = "";
  }
  return { desde, hasta };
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
