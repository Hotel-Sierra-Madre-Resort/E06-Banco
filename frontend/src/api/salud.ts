import { leerJsonOError } from "@/api/transacciones";

export interface EstadoSalud {
  estatus: "ok";
  base_de_datos: "ok";
}

export async function consultarSalud(signal?: AbortSignal): Promise<EstadoSalud> {
  const respuesta = await fetch("/api/salud", { signal });
  return leerJsonOError<EstadoSalud>(respuesta, "No se pudo verificar el estado del servicio.");
}
