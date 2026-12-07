import type { LocationQuery } from "vue-router";

import type { EstatusCuenta, TipoCliente } from "@/api/cuentas";
import type { SistemaSolicitante } from "@/api/transacciones";
import { ESTATUS_CUENTA, SISTEMAS_SOLICITANTES, TIPOS_CLIENTE } from "@/lib/formato";
import {
  LIMITE_POR_PAGINA,
  enOpciones,
  escribirPaginacion,
  leerPaginacion,
  primerValor,
  serializarQueryCanonica,
  type TamanoPagina,
} from "@/lib/queryBitacora";

export interface EstadoFiltrosCuentas {
  q: string;
  sistema: SistemaSolicitante | "";
  tipo_cliente: TipoCliente | "";
  estatus: EstatusCuenta | "";
}

export interface EstadoCuentasUrl {
  filtros: EstadoFiltrosCuentas;
  limite: TamanoPagina;
  desplazamiento: number;
}

export function crearFiltrosCuentasVacios(): EstadoFiltrosCuentas {
  return { q: "", sistema: "", tipo_cliente: "", estatus: "" };
}

export function leerEstadoCuentasDesdeQuery(query: LocationQuery): EstadoCuentasUrl {
  const q = primerValor(query.q).replace(/\0/g, "").trim().slice(0, 120);
  const sistema = enOpciones<SistemaSolicitante>(primerValor(query.sistema), SISTEMAS_SOLICITANTES);
  const tipoCliente = enOpciones<TipoCliente>(primerValor(query.tipo_cliente), TIPOS_CLIENTE);
  const estatus = enOpciones<EstatusCuenta>(primerValor(query.estatus), ESTATUS_CUENTA);

  return {
    filtros: { q, sistema, tipo_cliente: tipoCliente, estatus },
    ...leerPaginacion(query, LIMITE_POR_PAGINA),
  };
}

export function construirQueryCuentas(estado: EstadoCuentasUrl): Record<string, string> {
  const query: Record<string, string> = {};
  const qLimpia = estado.filtros.q.trim();
  if (qLimpia) query.q = qLimpia;
  if (estado.filtros.sistema) query.sistema = estado.filtros.sistema;
  if (estado.filtros.tipo_cliente) query.tipo_cliente = estado.filtros.tipo_cliente;
  if (estado.filtros.estatus) query.estatus = estado.filtros.estatus;
  escribirPaginacion(query, estado, LIMITE_POR_PAGINA);
  return query;
}

export function claveCuentasQuery(estado: EstadoCuentasUrl): string {
  return serializarQueryCanonica(construirQueryCuentas(estado));
}
