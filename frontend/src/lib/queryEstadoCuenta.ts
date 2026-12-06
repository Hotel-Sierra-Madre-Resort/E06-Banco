import type { LocationQuery } from "vue-router";

import {
  MAX_DESPLAZAMIENTO,
  TAMANOS_PAGINA,
  fechaIsoValida,
  serializarQueryCanonica,
  type TamanoPagina,
} from "@/lib/queryBitacora";
import { calcularRangoDias } from "@/lib/series";

export const LIMITE_MOVIMIENTOS_DEFECTO: TamanoPagina = 25;
const FOLIO_OPERACION_RE = /^OP-\d{4}-\d{6}$/;

export interface EstadoCuentaDetalleUrl {
  desde: string;
  hasta: string;
  todo: boolean;
  limite: TamanoPagina;
  desplazamiento: number;
  folio: string | null;
}

function primerValor(valor: LocationQuery[string]): string {
  if (Array.isArray(valor)) return typeof valor[0] === "string" ? valor[0] : "";
  return typeof valor === "string" ? valor : "";
}

export function leerEstadoCuentaDesdeQuery(query: LocationQuery): EstadoCuentaDetalleUrl {
  const todo = primerValor(query.todo) === "1";
  let desde = fechaIsoValida(primerValor(query.desde));
  let hasta = fechaIsoValida(primerValor(query.hasta));
  if (desde && hasta && desde > hasta) {
    hasta = "";
  }

  if (todo) {
    desde = "";
    hasta = "";
  } else if (!desde && !hasta) {
    const porDefecto = calcularRangoDias(30);
    desde = porDefecto.desde;
    hasta = porDefecto.hasta;
  }

  const limiteRaw = Number.parseInt(primerValor(query.limite), 10);
  const limite = (TAMANOS_PAGINA as readonly number[]).includes(limiteRaw)
    ? (limiteRaw as TamanoPagina)
    : LIMITE_MOVIMIENTOS_DEFECTO;

  const paginaRaw = Number.parseInt(primerValor(query.pagina), 10);
  const pagina = Number.isSafeInteger(paginaRaw) && paginaRaw >= 1 ? paginaRaw : 1;
  const desplazamientoCandidato = (pagina - 1) * limite;
  const desplazamiento =
    desplazamientoCandidato <= MAX_DESPLAZAMIENTO ? desplazamientoCandidato : 0;

  const folioBruto = primerValor(query.folio);
  const folio = FOLIO_OPERACION_RE.test(folioBruto) ? folioBruto : null;

  return { desde, hasta, todo, limite, desplazamiento, folio };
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
  if (estado.limite !== LIMITE_MOVIMIENTOS_DEFECTO) {
    query.limite = String(estado.limite);
  }
  const pagina = Math.floor(estado.desplazamiento / estado.limite) + 1;
  if (pagina > 1) query.pagina = String(pagina);
  if (estado.folio) query.folio = estado.folio;
  return query;
}

export function claveConsultaEstadoCuenta(estado: EstadoCuentaDetalleUrl): string {
  return serializarQueryCanonica(construirQueryEstadoCuenta({ ...estado, folio: null }));
}
