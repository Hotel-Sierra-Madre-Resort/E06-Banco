import type { LocationQuery } from "vue-router";

import type { EstatusCuenta, TipoCliente } from "@/api/cuentas";
import type { SistemaSolicitante } from "@/api/transacciones";
import { ESTATUS_CUENTA, SISTEMAS_SOLICITANTES, TIPOS_CLIENTE } from "@/lib/formato";
import {
  LIMITE_POR_PAGINA,
  MAX_DESPLAZAMIENTO,
  TAMANOS_PAGINA,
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

function primerValor(valor: LocationQuery[string]): string {
  if (Array.isArray(valor)) return typeof valor[0] === "string" ? valor[0] : "";
  return typeof valor === "string" ? valor : "";
}

function enOpciones<T extends string>(valor: string, opciones: readonly T[]): T | "" {
  return (opciones as readonly string[]).includes(valor) ? (valor as T) : "";
}

export function leerEstadoCuentasDesdeQuery(query: LocationQuery): EstadoCuentasUrl {
  const q = primerValor(query.q).replace(/\0/g, "").trim().slice(0, 120);
  const sistema = enOpciones<SistemaSolicitante>(primerValor(query.sistema), SISTEMAS_SOLICITANTES);
  const tipoCliente = enOpciones<TipoCliente>(primerValor(query.tipo_cliente), TIPOS_CLIENTE);
  const estatus = enOpciones<EstatusCuenta>(primerValor(query.estatus), ESTATUS_CUENTA);

  const limiteRaw = Number.parseInt(primerValor(query.limite), 10);
  const limite = (TAMANOS_PAGINA as readonly number[]).includes(limiteRaw)
    ? (limiteRaw as TamanoPagina)
    : LIMITE_POR_PAGINA;

  const paginaRaw = Number.parseInt(primerValor(query.pagina), 10);
  const pagina = Number.isSafeInteger(paginaRaw) && paginaRaw >= 1 ? paginaRaw : 1;
  const desplazamientoCandidato = (pagina - 1) * limite;
  const desplazamiento =
    desplazamientoCandidato <= MAX_DESPLAZAMIENTO ? desplazamientoCandidato : 0;

  return {
    filtros: { q, sistema, tipo_cliente: tipoCliente, estatus },
    limite,
    desplazamiento,
  };
}

export function construirQueryCuentas(estado: EstadoCuentasUrl): Record<string, string> {
  const query: Record<string, string> = {};
  const qLimpia = estado.filtros.q.trim();
  if (qLimpia) query.q = qLimpia;
  if (estado.filtros.sistema) query.sistema = estado.filtros.sistema;
  if (estado.filtros.tipo_cliente) query.tipo_cliente = estado.filtros.tipo_cliente;
  if (estado.filtros.estatus) query.estatus = estado.filtros.estatus;
  if (estado.limite !== LIMITE_POR_PAGINA) query.limite = String(estado.limite);

  const pagina = Math.floor(estado.desplazamiento / estado.limite) + 1;
  if (pagina > 1) query.pagina = String(pagina);
  return query;
}

export function claveCuentasQuery(estado: EstadoCuentasUrl): string {
  return serializarQueryCanonica(construirQueryCuentas(estado));
}
