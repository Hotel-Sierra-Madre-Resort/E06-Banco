import {
  leerJsonOError,
  type OrigenTransaccion,
  type SistemaSolicitante,
  type TipoMovimiento,
  type TipoOperacion,
} from "@/api/transacciones";

export type TipoCliente = "GENERAL" | "COMERCIAL";

export type EstatusCuenta = "ACTIVA" | "INACTIVA";

export interface ResumenCuenta {
  numero_cuenta: string;
  titular: string;
  tipo_cliente: TipoCliente;
  estatus: EstatusCuenta;
  saldo: number;
  fecha_apertura: string;
  sistema: SistemaSolicitante | null;
  ultimo_movimiento: string | null;
}

export interface ListadoCuentas {
  total: number;
  limite: number;
  desplazamiento: number;
  cuentas: ResumenCuenta[];
}

export interface DetalleCuenta extends ResumenCuenta {
  transacciones_rechazadas: number;
}

export interface PeriodoEstadoCuenta {
  desde: string | null;
  hasta: string | null;
  saldo_inicial: number;
  abonos: number;
  cargos: number;
  saldo_final: number;
}

export interface MovimientoCuenta {
  folio_operacion: string;
  fecha_hora: string;
  tipo_movimiento: TipoMovimiento;
  tipo_operacion: TipoOperacion;
  importe: number;
  saldo_resultante: number;
  contraparte: string | null;
  sistema_solicitante: OrigenTransaccion | null;
  concepto: string | null;
}

export interface EstadoCuenta {
  numero_cuenta: string;
  periodo: PeriodoEstadoCuenta;
  total: number;
  limite: number;
  desplazamiento: number;
  movimientos: MovimientoCuenta[];
}

export interface FiltrosCuentas {
  q?: string;
  sistema?: SistemaSolicitante | "";
  tipo_cliente?: TipoCliente | "";
  estatus?: EstatusCuenta | "";
  limite?: number;
  desplazamiento?: number;
}

export interface FiltrosMovimientosCuenta {
  desde?: string;
  hasta?: string;
  limite?: number;
  desplazamiento?: number;
}

export async function listarCuentas(
  filtros: FiltrosCuentas = {},
  signal?: AbortSignal,
): Promise<ListadoCuentas> {
  const parametros = new URLSearchParams();
  if (filtros.q?.trim()) parametros.set("q", filtros.q.trim());
  if (filtros.sistema) parametros.set("sistema", filtros.sistema);
  if (filtros.tipo_cliente) parametros.set("tipo_cliente", filtros.tipo_cliente);
  if (filtros.estatus) parametros.set("estatus", filtros.estatus);
  parametros.set("limite", String(filtros.limite ?? 100));
  parametros.set("desplazamiento", String(filtros.desplazamiento ?? 0));

  const respuesta = await fetch(`/api/cuentas?${parametros.toString()}`, { signal });
  return leerJsonOError<ListadoCuentas>(respuesta, "No se pudo consultar el listado de cuentas.");
}

export async function obtenerDetalleCuenta(
  numeroCuenta: string,
  signal?: AbortSignal,
): Promise<DetalleCuenta> {
  const respuesta = await fetch(`/api/cuentas/${encodeURIComponent(numeroCuenta)}`, { signal });
  return leerJsonOError<DetalleCuenta>(respuesta, "No se pudo consultar el detalle de la cuenta.");
}

export async function listarMovimientosCuenta(
  numeroCuenta: string,
  filtros: FiltrosMovimientosCuenta = {},
  signal?: AbortSignal,
): Promise<EstadoCuenta> {
  const parametros = new URLSearchParams();
  if (filtros.desde) parametros.set("desde", filtros.desde);
  if (filtros.hasta) parametros.set("hasta", filtros.hasta);
  parametros.set("limite", String(filtros.limite ?? 25));
  parametros.set("desplazamiento", String(filtros.desplazamiento ?? 0));

  const respuesta = await fetch(
    `/api/cuentas/${encodeURIComponent(numeroCuenta)}/movimientos?${parametros.toString()}`,
    { signal },
  );
  return leerJsonOError<EstadoCuenta>(
    respuesta,
    "No se pudo consultar los movimientos de la cuenta.",
  );
}
