import {
  leerJsonOError,
  type OrigenTransaccion,
  type TipoMovimiento,
  type TipoOperacion,
} from "@/api/transacciones";

export interface MovimientoLibro {
  folio_operacion: string;
  fecha_hora: string;
  numero_cuenta: string;
  titular: string;
  tipo_movimiento: TipoMovimiento;
  tipo_operacion: TipoOperacion;
  importe: number;
  saldo_resultante: number;
  contraparte: string | null;
  sistema_solicitante: OrigenTransaccion | null;
  concepto: string | null;
}

export interface ListadoMovimientos {
  total: number;
  limite: number;
  desplazamiento: number;
  movimientos: MovimientoLibro[];
}

export interface FiltrosMovimientos {
  q?: string;
  numero_cuenta?: string;
  tipo_movimiento?: TipoMovimiento | "";
  tipo_operacion?: TipoOperacion | "";
  sistema_solicitante?: OrigenTransaccion | "";
  desde?: string;
  hasta?: string;
  limite?: number;
  desplazamiento?: number;
}

export async function listarMovimientos(
  filtros: FiltrosMovimientos = {},
  signal?: AbortSignal,
): Promise<ListadoMovimientos> {
  const parametros = new URLSearchParams();

  if (filtros.q?.trim()) parametros.set("q", filtros.q.trim());
  if (filtros.numero_cuenta?.trim()) parametros.set("numero_cuenta", filtros.numero_cuenta.trim());
  if (filtros.tipo_movimiento) parametros.set("tipo_movimiento", filtros.tipo_movimiento);
  if (filtros.tipo_operacion) parametros.set("tipo_operacion", filtros.tipo_operacion);
  if (filtros.sistema_solicitante) {
    parametros.set("sistema_solicitante", filtros.sistema_solicitante);
  }
  if (filtros.desde) parametros.set("desde", filtros.desde);
  if (filtros.hasta) parametros.set("hasta", filtros.hasta);
  parametros.set("limite", String(filtros.limite ?? 100));
  parametros.set("desplazamiento", String(filtros.desplazamiento ?? 0));

  const respuesta = await fetch(`/api/movimientos?${parametros.toString()}`, { signal });
  return leerJsonOError<ListadoMovimientos>(
    respuesta,
    "No se pudo consultar el libro de movimientos.",
  );
}
