import type { LocationQuery } from "vue-router";

import type { OrigenTransaccion, TipoMovimiento, TipoOperacion } from "@/api/transacciones";
import { ORIGENES_TRANSACCION } from "@/lib/formato";
import {
  LIMITE_POR_PAGINA,
  enOpciones,
  escribirPaginacion,
  leerFolioOperacion,
  leerPaginacion,
  leerRangoFechas,
  primerValor,
  serializarQueryCanonica,
  type TamanoPagina,
} from "@/lib/queryUrl";

export const CUENTA_EXACTA_RE = /^\d{10}$/;

const TIPOS_MOVIMIENTO: readonly TipoMovimiento[] = ["DEPOSITO", "RETIRO"];
const TIPOS_OPERACION: readonly TipoOperacion[] = ["DEPOSITO", "RETIRO", "TRANSFERENCIA"];

export interface EstadoFiltrosMovimientos {
  q: string;
  numero_cuenta: string;
  tipo_movimiento: TipoMovimiento | "";
  tipo_operacion: TipoOperacion | "";
  sistema_solicitante: OrigenTransaccion | "";
  desde: string;
  hasta: string;
}

export interface EstadoMovimientosUrl {
  filtros: EstadoFiltrosMovimientos;
  limite: TamanoPagina;
  desplazamiento: number;
  folio: string | null;
}

export function crearFiltrosMovimientosVacios(): EstadoFiltrosMovimientos {
  return {
    q: "",
    numero_cuenta: "",
    tipo_movimiento: "",
    tipo_operacion: "",
    sistema_solicitante: "",
    desde: "",
    hasta: "",
  };
}

export function leerEstadoMovimientosDesdeQuery(query: LocationQuery): EstadoMovimientosUrl {
  const q = primerValor(query.q).replace(/\0/g, "").trim().slice(0, 120);
  const cuentaCruda = primerValor(query.numero_cuenta).trim();
  const numeroCuenta = CUENTA_EXACTA_RE.test(cuentaCruda) ? cuentaCruda : "";
  const tipoMovimiento = enOpciones<TipoMovimiento>(
    primerValor(query.tipo_movimiento),
    TIPOS_MOVIMIENTO,
  );
  const tipoOperacion = enOpciones<TipoOperacion>(
    primerValor(query.tipo_operacion),
    TIPOS_OPERACION,
  );
  const sistemaSolicitante = enOpciones<OrigenTransaccion>(
    primerValor(query.sistema_solicitante),
    ORIGENES_TRANSACCION,
  );
  const { desde, hasta } = leerRangoFechas(query);
  const { limite, desplazamiento } = leerPaginacion(query, LIMITE_POR_PAGINA);
  const folio = leerFolioOperacion(query);

  return {
    filtros: {
      q,
      numero_cuenta: numeroCuenta,
      tipo_movimiento: tipoMovimiento,
      tipo_operacion: tipoOperacion,
      sistema_solicitante: sistemaSolicitante,
      desde,
      hasta,
    },
    limite,
    desplazamiento,
    folio,
  };
}

export function construirQueryMovimientosDesdeEstado(
  estado: EstadoMovimientosUrl,
): Record<string, string> {
  const query: Record<string, string> = {};
  const qLimpia = estado.filtros.q.trim();

  if (qLimpia) query.q = qLimpia;
  if (CUENTA_EXACTA_RE.test(estado.filtros.numero_cuenta)) {
    query.numero_cuenta = estado.filtros.numero_cuenta;
  }
  if (estado.filtros.tipo_movimiento) query.tipo_movimiento = estado.filtros.tipo_movimiento;
  if (estado.filtros.tipo_operacion) query.tipo_operacion = estado.filtros.tipo_operacion;
  if (estado.filtros.sistema_solicitante) {
    query.sistema_solicitante = estado.filtros.sistema_solicitante;
  }
  if (estado.filtros.desde) query.desde = estado.filtros.desde;
  if (estado.filtros.hasta) query.hasta = estado.filtros.hasta;
  escribirPaginacion(query, estado, LIMITE_POR_PAGINA);
  if (estado.folio) query.folio = estado.folio;

  return query;
}

export function claveConsultaMovimientos(estado: EstadoMovimientosUrl): string {
  return serializarQueryCanonica(
    construirQueryMovimientosDesdeEstado({ ...estado, folio: null }),
  );
}
