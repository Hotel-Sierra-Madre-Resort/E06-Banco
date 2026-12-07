import type { LocationQuery } from "vue-router";

export const TAMANOS_PAGINA = [25, 50, 100] as const;
export type TamanoPagina = (typeof TAMANOS_PAGINA)[number];

export const LIMITE_POR_PAGINA: TamanoPagina = 100;
export const MAX_DESPLAZAMIENTO = 1_000_000;

const FECHA_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const FOLIO_OPERACION_RE = /^OP-\d{4}-\d{6}$/;
const ENTERO_POSITIVO_RE = /^\d+$/;

export function primerValor(valor: LocationQuery[string]): string {
  if (Array.isArray(valor)) return typeof valor[0] === "string" ? valor[0] : "";
  return typeof valor === "string" ? valor : "";
}

export function enOpciones<T extends string>(valor: string, opciones: readonly T[]): T | "" {
  return (opciones as readonly string[]).includes(valor) ? (valor as T) : "";
}

function enteroEstricto(valor: string): number | null {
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

export function leerRangoFechas(query: LocationQuery): { desde: string; hasta: string } {
  const desde = fechaIsoValida(primerValor(query.desde));
  const hasta = fechaIsoValida(primerValor(query.hasta));
  return { desde, hasta: desde && hasta && desde > hasta ? "" : hasta };
}

export function leerPaginacion(
  query: LocationQuery,
  limitePorDefecto: TamanoPagina,
): { limite: TamanoPagina; desplazamiento: number } {
  const limiteNumero = enteroEstricto(primerValor(query.limite));
  const limite =
    limiteNumero !== null && (TAMANOS_PAGINA as readonly number[]).includes(limiteNumero)
      ? (limiteNumero as TamanoPagina)
      : limitePorDefecto;

  const paginaNumero = enteroEstricto(primerValor(query.pagina));
  const pagina = paginaNumero !== null && paginaNumero >= 1 ? paginaNumero : 1;
  const desplazamiento = (pagina - 1) * limite;
  return { limite, desplazamiento: desplazamiento <= MAX_DESPLAZAMIENTO ? desplazamiento : 0 };
}

export function escribirPaginacion(
  query: Record<string, string>,
  paginacion: { limite: TamanoPagina; desplazamiento: number },
  limitePorDefecto: TamanoPagina,
): void {
  if (paginacion.limite !== limitePorDefecto) query.limite = String(paginacion.limite);
  const pagina = Math.floor(paginacion.desplazamiento / paginacion.limite) + 1;
  if (pagina > 1) query.pagina = String(pagina);
}

export function leerFolioOperacion(query: LocationQuery): string | null {
  const folio = primerValor(query.folio);
  return FOLIO_OPERACION_RE.test(folio) ? folio : null;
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
