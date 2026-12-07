import type { LocationQuery } from "vue-router";

import {
  MAX_DESPLAZAMIENTO,
  TAMANOS_PAGINA,
  enteroEstricto,
  fechaIsoValida,
  primerValor,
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

  const limiteNumero = enteroEstricto(primerValor(query.limite));
  const limite =
    limiteNumero !== null && (TAMANOS_PAGINA as readonly number[]).includes(limiteNumero)
      ? (limiteNumero as TamanoPagina)
      : LIMITE_MOVIMIENTOS_DEFECTO;

  const paginaNumero = enteroEstricto(primerValor(query.pagina));
  const pagina = paginaNumero !== null && paginaNumero >= 1 ? paginaNumero : 1;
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
