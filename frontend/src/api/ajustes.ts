import { leerJsonOError, type DetalleTransaccion } from "@/api/transacciones";

export type TipoAjuste = "DEPOSITO" | "RETIRO";

export interface SolicitudAjuste {
  numero_cuenta: string;
  tipo: TipoAjuste;
  importe: number;
  concepto: string;
}

export async function crearAjuste(
  solicitud: SolicitudAjuste,
  clave: string,
  signal?: AbortSignal,
): Promise<DetalleTransaccion> {
  const respuesta = await fetch("/api/ajustes", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${clave}`,
    },
    body: JSON.stringify(solicitud),
    signal,
  });

  return leerJsonOError<DetalleTransaccion>(
    respuesta,
    "No se pudo registrar el ajuste en la ventanilla.",
  );
}
