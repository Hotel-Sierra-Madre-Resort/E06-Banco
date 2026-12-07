import type { LocationQuery } from "vue-router";

import type {
  CodigoRechazo,
  Estatus,
  SistemaSolicitante,
  TipoOperacion,
} from "@/api/transacciones";
import { CODIGOS_RECHAZO, SISTEMAS_SOLICITANTES } from "@/lib/formato";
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

export interface EstadoFiltrosBitacora {
  q: string;
  estatus: Estatus | "";
  codigo_rechazo: CodigoRechazo | "";
  tipo_operacion: TipoOperacion | "";
  sistema_solicitante: SistemaSolicitante | "";
  desde: string;
  hasta: string;
}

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
  const { desde, hasta } = leerRangoFechas(query);
  const { limite, desplazamiento } = leerPaginacion(query, LIMITE_POR_PAGINA);
  const folio = leerFolioOperacion(query);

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
  escribirPaginacion(query, estado, LIMITE_POR_PAGINA);
  if (estado.folio) query.folio = estado.folio;

  return query;
}

export function claveConsultaListado(estado: EstadoBitacoraUrl): string {
  return serializarQueryCanonica(construirQueryDesdeEstado({ ...estado, folio: null }));
}
