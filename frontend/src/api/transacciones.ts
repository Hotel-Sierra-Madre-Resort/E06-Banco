export type Estatus = "APROBADA" | "RECHAZADA";

export type TipoOperacion = "DEPOSITO" | "RETIRO" | "TRANSFERENCIA";

export type TipoMovimiento = "RETIRO" | "DEPOSITO";

export type SistemaSolicitante = "RES" | "VST" | "VGS" | "SRE" | "SPA" | "GEE" | "GJA" | "CIO";

export type OrigenTransaccion = SistemaSolicitante | "BCO";

export type CodigoRechazo = "R01" | "R02" | "R03" | "R04" | "R05" | "R06";

export interface ResumenTransaccion {
  folio_operacion: string;
  folio_solicitud: string | null;
  fecha_hora: string;
  tipo_operacion: TipoOperacion;
  cuenta_origen: string | null;
  cuenta_destino: string | null;
  importe: number | null;
  estatus: Estatus;
  codigo_rechazo: CodigoRechazo | null;
  sistema_solicitante: OrigenTransaccion | null;
  concepto: string | null;
}

export interface ListadoTransacciones {
  total: number;
  limite: number;
  desplazamiento: number;
  transacciones: ResumenTransaccion[];
}

export interface DetalleMovimiento {
  tipo_movimiento: TipoMovimiento;
  numero_cuenta: string;
  importe: number;
  saldo_resultante: number;
}

export interface DetalleTransaccion extends ResumenTransaccion {
  titular_origen: string | null;
  motivo_rechazo: string | null;
  fecha_hora_solicitud: string | null;
  movimientos: DetalleMovimiento[];
}

export interface FiltrosListado {
  q?: string;
  estatus?: Estatus | "";
  codigo_rechazo?: CodigoRechazo | "";
  tipo_operacion?: TipoOperacion | "";
  sistema_solicitante?: OrigenTransaccion | "";
  desde?: string;
  hasta?: string;
  limite?: number;
  desplazamiento?: number;
}

export interface ErrorApi {
  error: string;
  mensaje: string;
}

export class ErrorServicio extends Error {
  readonly codigo: string;
  readonly estadoHttp: number;

  constructor(mensaje: string, codigo = "ERROR_SERVICIO", estadoHttp = 500) {
    super(mensaje);
    this.name = "ErrorServicio";
    this.codigo = codigo;
    this.estadoHttp = estadoHttp;
  }
}

export async function leerJsonOError<T>(
  respuesta: Response,
  mensajePredeterminado = "No se pudo completar la consulta de transacciones.",
): Promise<T> {
  if (respuesta.ok) {
    return (await respuesta.json()) as T;
  }

  let mensaje = mensajePredeterminado;
  let codigo = "ERROR_HTTP";

  try {
    const cuerpo = (await respuesta.json()) as Partial<ErrorApi>;
    if (cuerpo.mensaje) mensaje = cuerpo.mensaje;
    if (cuerpo.error) codigo = cuerpo.error;
  } catch {
    // Respuesta sin JSON válido; se conserva el mensaje genérico.
  }

  throw new ErrorServicio(mensaje, codigo, respuesta.status);
}

export async function listarTransacciones(
  filtros: FiltrosListado,
  signal?: AbortSignal,
): Promise<ListadoTransacciones> {
  const parametros = new URLSearchParams();

  if (filtros.q?.trim()) parametros.set("q", filtros.q.trim());
  if (filtros.estatus) parametros.set("estatus", filtros.estatus);
  if (filtros.codigo_rechazo) parametros.set("codigo_rechazo", filtros.codigo_rechazo);
  if (filtros.tipo_operacion) parametros.set("tipo_operacion", filtros.tipo_operacion);
  if (filtros.sistema_solicitante) {
    parametros.set("sistema_solicitante", filtros.sistema_solicitante);
  }
  if (filtros.desde) parametros.set("desde", filtros.desde);
  if (filtros.hasta) parametros.set("hasta", filtros.hasta);
  parametros.set("limite", String(filtros.limite ?? 100));
  parametros.set("desplazamiento", String(filtros.desplazamiento ?? 0));

  const respuesta = await fetch(`/api/transacciones?${parametros.toString()}`, { signal });
  return leerJsonOError<ListadoTransacciones>(respuesta);
}

export async function obtenerDetalleTransaccion(
  folioOperacion: string,
  signal?: AbortSignal,
): Promise<DetalleTransaccion> {
  const respuesta = await fetch(`/api/transacciones/${encodeURIComponent(folioOperacion)}`, {
    signal,
  });
  return leerJsonOError<DetalleTransaccion>(respuesta);
}
