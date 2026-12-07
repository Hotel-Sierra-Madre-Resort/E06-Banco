import { leerJsonOError, type CodigoRechazo, type SistemaSolicitante, type TipoOperacion } from "@/api/transacciones";

export interface TotalesResumen {
  total: number;
  aprobadas: number;
  rechazadas: number;
  importe_aprobado: number;
  ultima_actividad: string | null;
}

export interface ResumenPorSistema {
  sistema_solicitante: SistemaSolicitante | null;
  total: number;
  aprobadas: number;
  rechazadas: number;
  importe_aprobado: number;
  codigo_rechazo_frecuente: CodigoRechazo | null;
  ultima_actividad: string | null;
}

export interface ResumenPorCodigo {
  codigo_rechazo: CodigoRechazo;
  motivo: string;
  total: number;
}

export interface ResumenPorTipo {
  tipo_operacion: TipoOperacion;
  total: number;
  aprobadas: number;
}

export interface ActividadDiaria {
  fecha: string;
  aprobadas: number;
  rechazadas: number;
}

export interface ResumenOperacion {
  desde: string | null;
  hasta: string | null;
  totales: TotalesResumen;
  por_sistema: ResumenPorSistema[];
  por_codigo: ResumenPorCodigo[];
  por_tipo: ResumenPorTipo[];
  por_dia: ActividadDiaria[];
}

export interface FiltrosResumen {
  desde?: string;
  hasta?: string;
}

export async function obtenerResumen(
  filtros: FiltrosResumen = {},
  signal?: AbortSignal,
): Promise<ResumenOperacion> {
  const parametros = new URLSearchParams();
  if (filtros.desde) parametros.set("desde", filtros.desde);
  if (filtros.hasta) parametros.set("hasta", filtros.hasta);

  const sufijo = parametros.toString();
  const ruta = sufijo ? `/api/resumen?${sufijo}` : "/api/resumen";
  const respuesta = await fetch(ruta, { signal });
  return leerJsonOError<ResumenOperacion>(respuesta, "No se pudo consultar el resumen operativo.");
}
