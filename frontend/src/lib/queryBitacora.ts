import type { LocationQuery } from "vue-router";

import type {
  CodigoRechazo,
  Estatus,
  SistemaSolicitante,
  TipoOperacion,
} from "@/api/transacciones";
import { CODIGOS_RECHAZO, SISTEMAS_SOLICITANTES } from "@/lib/formato";

export interface EstadoFiltrosBitacora {
  q: string;
  estatus: Estatus | "";
  codigo_rechazo: CodigoRechazo | "";
  tipo_operacion: TipoOperacion | "";
  sistema_solicitante: SistemaSolicitante | "";
  desde: string;
  hasta: string;
}

export const TAMANOS_PAGINA = [25, 50, 100] as const;
export type TamanoPagina = (typeof TAMANOS_PAGINA)[number];

export const LIMITE_POR_PAGINA: TamanoPagina = 100;
export const MAX_DESPLAZAMIENTO = 1_000_000;

const FECHA_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const FOLIO_OPERACION_RE = /^OP-\d{4}-\d{6}$/;
const ENTERO_POSITIVO_RE = /^\d+$/;

export interface EstadoBitacoraUrl {
  filtros: EstadoFiltrosBitacora;
  limite: TamanoPagina;
  desplazamiento: number;
  folio: string | null;
}

export function crearFiltrosVacios(): EstadoFiltrosBitacora {
  return {
    q: "",
    estatus: "",
    codigo_rechazo: "",
    tipo_operacion: "",
    sistema_solicitante: "",
    desde: "",
    hasta: "",
  };
}

export function primerValor(valor: LocationQuery[string]): string {
  if (Array.isArray(valor)) return typeof valor[0] === "string" ? valor[0] : "";
  return typeof valor === "string" ? valor : "";
}

export function enOpciones<T extends string>(valor: string, opciones: readonly T[]): T | "" {
  return (opciones as readonly string[]).includes(valor) ? (valor as T) : "";
}

export function enteroEstricto(valor: string): number | null {
  if (!ENTERO_POSITIVO_RE.test(valor)) return null;
  const numero = Number.parseInt(valor, 10);
  return Number.isSafeInteger(numero) ? numero : null;
}

const FECHA_MINIMA = "0001-01-01";

export function fechaIsoValida(valor: string): string {
  if (!FECHA_ISO_RE.test(valor) || valor < FECHA_MINIMA) return "";
  const marca = Date.parse(`${valor}T00:00:00Z`);
  if (Number.isNaN(marca)) return "";
  return new Date(marca).toISOString().startsWith(valor) ? valor : "";
}

export function leerEstadoDesdeQuery(query: LocationQuery): EstadoBitacoraUrl {
  const q = primerValor(query.q).replace(/\0/g, "").trim().slice(0, 120);
  const estatus = enOpciones<Estatus>(primerValor(query.estatus), ["APROBADA", "RECHAZADA"]);
  const codigo =
    estatus === "APROBADA"
      ? ""
      : enOpciones<CodigoRechazo>(primerValor(query.codigo_rechazo), CODIGOS_RECHAZO);
  const tipoOperacion = enOpciones<TipoOperacion>(primerValor(query.tipo_operacion), [
    "DEPOSITO",
    "RETIRO",
    "TRANSFERENCIA",
  ]);
  const sistemaSolicitante = enOpciones<SistemaSolicitante>(
    primerValor(query.sistema_solicitante),
    SISTEMAS_SOLICITANTES,
  );
  const desde = fechaIsoValida(primerValor(query.desde));
  let hasta = fechaIsoValida(primerValor(query.hasta));
  if (desde && hasta && desde > hasta) {
    hasta = "";
  }

  const limiteNumero = enteroEstricto(primerValor(query.limite));
  const limite =
    limiteNumero !== null && (TAMANOS_PAGINA as readonly number[]).includes(limiteNumero)
      ? (limiteNumero as TamanoPagina)
      : LIMITE_POR_PAGINA;

  const paginaNumero = enteroEstricto(primerValor(query.pagina));
  const paginaCandidata = paginaNumero !== null && paginaNumero >= 1 ? paginaNumero : 1;
  const desplazamientoCandidato = (paginaCandidata - 1) * limite;
  const desplazamiento =
    desplazamientoCandidato <= MAX_DESPLAZAMIENTO ? desplazamientoCandidato : 0;

  const folioBruto = primerValor(query.folio);
  const folio = FOLIO_OPERACION_RE.test(folioBruto) ? folioBruto : null;

  return {
    filtros: {
      q,
      estatus,
      codigo_rechazo: codigo,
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

export function construirQueryDesdeEstado(estado: EstadoBitacoraUrl): Record<string, string> {
  const query: Record<string, string> = {};
  const qLimpia = estado.filtros.q.trim();

  if (qLimpia) query.q = qLimpia;
  if (estado.filtros.estatus) query.estatus = estado.filtros.estatus;
  if (estado.filtros.codigo_rechazo && estado.filtros.estatus !== "APROBADA") {
    query.codigo_rechazo = estado.filtros.codigo_rechazo;
  }
  if (estado.filtros.tipo_operacion) query.tipo_operacion = estado.filtros.tipo_operacion;
  if (estado.filtros.sistema_solicitante) {
    query.sistema_solicitante = estado.filtros.sistema_solicitante;
  }
  if (estado.filtros.desde) query.desde = estado.filtros.desde;
  if (estado.filtros.hasta) query.hasta = estado.filtros.hasta;
  if (estado.limite !== LIMITE_POR_PAGINA) query.limite = String(estado.limite);

  const pagina = Math.floor(estado.desplazamiento / estado.limite) + 1;
  if (pagina > 1) query.pagina = String(pagina);
  if (estado.folio) query.folio = estado.folio;

  return query;
}

export function serializarQueryCanonica(query: LocationQuery | Record<string, string>): string {
  const parametros = new URLSearchParams();
  for (const clave of Object.keys(query).sort()) {
    const valor = primerValor(query[clave]);
    if (valor !== "") {
      parametros.set(clave, valor);
    }
  }
  return parametros.toString();
}

export function claveConsultaListado(estado: EstadoBitacoraUrl): string {
  return serializarQueryCanonica(construirQueryDesdeEstado({ ...estado, folio: null }));
}
