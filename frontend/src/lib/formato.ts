import type { EstatusCuenta, TipoCliente } from "@/api/cuentas";
import type {
  CodigoRechazo,
  Estatus,
  OrigenTransaccion,
  SistemaSolicitante,
  TipoMovimiento,
  TipoOperacion,
} from "@/api/transacciones";

export const NOMBRES_SISTEMAS: Record<OrigenTransaccion, string> = {
  RES: "Gestión de Reservas",
  VST: "Venta de Servicios Turísticos",
  VGS: "Venta y Gestión de Souvenirs",
  SRE: "Servicio de Restaurante",
  SPA: "Gestión de Spa",
  GEE: "Gestión y Ejecución de Eventos",
  GJA: "Gestión de Juegos y Apuestas del Casino",
  CIO: "Servicio de Recepción",
  BCO: "Banco",
};

export const TIPOS_CLIENTE: readonly TipoCliente[] = ["GENERAL", "COMERCIAL"];

export const ESTATUS_CUENTA: readonly EstatusCuenta[] = ["ACTIVA", "INACTIVA"];

export const SISTEMAS_SOLICITANTES: readonly SistemaSolicitante[] = [
  "RES",
  "VST",
  "VGS",
  "SRE",
  "SPA",
  "GEE",
  "GJA",
  "CIO",
];

export const ORIGENES_TRANSACCION: readonly OrigenTransaccion[] = [
  ...SISTEMAS_SOLICITANTES,
  "BCO",
];

export const CODIGOS_RECHAZO: readonly CodigoRechazo[] = [
  "R01",
  "R02",
  "R03",
  "R04",
  "R05",
  "R06",
];

const MESES_CORTOS = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
] as const;

const ETIQUETAS_TIPO_OPERACION: Record<TipoOperacion, string> = {
  DEPOSITO: "Depósito",
  RETIRO: "Retiro",
  TRANSFERENCIA: "Transferencia",
};

const ETIQUETAS_ESTATUS: Record<Estatus, string> = {
  APROBADA: "Aprobada",
  RECHAZADA: "Rechazada",
};

const ETIQUETAS_TIPO_MOVIMIENTO: Record<TipoMovimiento, string> = {
  RETIRO: "Retiro",
  DEPOSITO: "Depósito",
};

const FORMATEADOR_FECHA_HERMOSILLO = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Hermosillo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

interface PartesFecha {
  dia: string;
  mesNumero: string;
  mesIndice: number;
  anio: string;
  hora: string;
  minuto: string;
  segundo: string;
}

function extraerPartesHermosillo(fechaIso: string | null | undefined): PartesFecha | null {
  if (!fechaIso) return null;
  const fecha = new Date(fechaIso);
  if (Number.isNaN(fecha.getTime())) return null;

  const mapa = new Map<string, string>();
  for (const parte of FORMATEADOR_FECHA_HERMOSILLO.formatToParts(fecha)) {
    mapa.set(parte.type, parte.value);
  }

  const mesNumero = mapa.get("month") ?? "";
  const mesIndice = Number.parseInt(mesNumero, 10) - 1;
  if (mesIndice < 0 || mesIndice >= MESES_CORTOS.length) return null;

  return {
    dia: mapa.get("day") ?? "",
    mesNumero,
    mesIndice,
    anio: mapa.get("year") ?? "",
    hora: mapa.get("hour") ?? "",
    minuto: mapa.get("minute") ?? "",
    segundo: mapa.get("second") ?? "",
  };
}

export function formatearImporte(importe: number | null | undefined): string {
  if (importe === null || importe === undefined || Number.isNaN(importe)) return "—";

  const signo = importe < 0 ? "-" : "";
  const [entero, decimal] = Math.abs(importe).toFixed(2).split(".");
  const conMiles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${signo}$${conMiles}.${decimal}`;
}

export function formatearCargo(importe: number | null | undefined): string {
  return formatearImporte(importe === null || importe === undefined ? importe : -importe);
}

export function formatearFechaHoraTabla(fechaIso: string | null | undefined): string {
  const partes = extraerPartesHermosillo(fechaIso);
  if (!partes) return "—";

  const diaSinCero = Number.parseInt(partes.dia, 10);
  const mesCorto = MESES_CORTOS[partes.mesIndice];
  return `${diaSinCero} ${mesCorto} ${partes.anio} · ${partes.hora}:${partes.minuto}`;
}

export function formatearFechaSolo(fechaIso: string | null | undefined): string {
  const partes = extraerPartesHermosillo(fechaIso);
  if (!partes) return "—";
  return `${partes.dia}/${partes.mesNumero}/${partes.anio}`;
}

export function formatearHoraSolo(fechaIso: string | null | undefined): string {
  const partes = extraerPartesHermosillo(fechaIso);
  if (!partes) return "—";
  return `${partes.hora}:${partes.minuto}:${partes.segundo}`;
}

export function formatearFechaArchivo(fecha: Date): string {
  const partes = extraerPartesHermosillo(fecha.toISOString());
  if (!partes) return "0000-00-00";
  return `${partes.anio}-${partes.mesNumero}-${partes.dia}`;
}

export function formatearHoraActualizacion(fecha: Date): string {
  return formatearHoraSolo(fecha.toISOString());
}

export function etiquetaTipoOperacion(tipo: TipoOperacion): string {
  return ETIQUETAS_TIPO_OPERACION[tipo];
}

export function etiquetaEstatus(estatus: Estatus): string {
  return ETIQUETAS_ESTATUS[estatus];
}

export function etiquetaTipoMovimiento(tipo: TipoMovimiento): string {
  return ETIQUETAS_TIPO_MOVIMIENTO[tipo];
}

export function etiquetaCargoAbono(tipo: TipoMovimiento): string {
  return tipo === "DEPOSITO" ? "Abono" : "Cargo";
}

export function etiquetaTipoCliente(tipo: TipoCliente): string {
  return tipo === "COMERCIAL" ? "Comercial" : "General";
}

export function etiquetaEstatusCuenta(estatus: EstatusCuenta): string {
  return estatus === "ACTIVA" ? "Activa" : "Inactiva";
}

export function etiquetaOrigen(origen: OrigenTransaccion): string {
  return origen === "BCO" ? NOMBRES_SISTEMAS.BCO : origen;
}

export function formatearPorcentaje(parte: number, total: number, decimales = 1): string {
  if (total <= 0) return `${(0).toFixed(decimales)} %`;
  return `${((parte / total) * 100).toFixed(decimales)} %`;
}

export function formatearFechaCalendario(fechaIso: string | null | undefined): string {
  if (!fechaIso || !/^\d{4}-\d{2}-\d{2}$/.test(fechaIso)) return "—";
  const [anio, mes, dia] = fechaIso.split("-");
  return `${dia}/${mes}/${anio}`;
}

export function fechaHoyHermosillo(referencia: Date = new Date()): string {
  return formatearFechaArchivo(referencia);
}

export function desplazarDiasIso(fechaIso: string, dias: number): string {
  const [anio, mes, dia] = fechaIso.split("-").map((n) => Number.parseInt(n, 10));
  const fecha = new Date(Date.UTC(anio, mes - 1, dia + dias));
  return fecha.toISOString().slice(0, 10);
}

export function formatearFechaRelativa(
  fechaIso: string | null | undefined,
  ahora: Date = new Date(),
): string {
  if (!fechaIso) return "—";
  const marca = Date.parse(fechaIso);
  if (Number.isNaN(marca)) return "—";

  const diferenciaMs = ahora.getTime() - marca;
  if (diferenciaMs < 0) return formatearFechaHoraTabla(fechaIso);

  const minutos = Math.floor(diferenciaMs / 60_000);
  if (minutos < 1) return "hace un momento";
  if (minutos < 60) return `hace ${minutos} ${minutos === 1 ? "minuto" : "minutos"}`;

  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `hace ${horas} ${horas === 1 ? "hora" : "horas"}`;

  const dias = Math.floor(horas / 24);
  return `hace ${dias} ${dias === 1 ? "día" : "días"}`;
}
