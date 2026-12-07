import type { MovimientoCuenta } from "@/api/cuentas";
import type { ActividadDiaria } from "@/api/resumen";
import { desplazarDiasIso, fechaHoyHermosillo } from "@/lib/formato";

export interface PuntoSaldo {
  etiqueta: string;
  saldo: number;
  fecha: string | null;
}

export function completarSerieDiaria(
  dias: readonly ActividadDiaria[],
  desde?: string,
  hasta?: string,
): ActividadDiaria[] {
  const mapa = new Map<string, ActividadDiaria>();
  for (const dia of dias) {
    mapa.set(dia.fecha, dia);
  }

  const inicio = desde || dias[0]?.fecha;
  const fin = hasta || dias[dias.length - 1]?.fecha;
  if (!inicio || !fin || inicio > fin) return [...dias];

  const resultado: ActividadDiaria[] = [];
  let cursor = inicio;
  // Tope defensivo por si alguien pasa un rango de muchos años en la URL.
  for (let pasos = 0; cursor <= fin && pasos < 730; pasos += 1) {
    resultado.push(mapa.get(cursor) ?? { fecha: cursor, aprobadas: 0, rechazadas: 0 });
    cursor = desplazarDiasIso(cursor, 1);
  }
  return resultado;
}

export function construirSerieSaldo(
  saldoInicial: number,
  movimientosDescendentes: readonly MovimientoCuenta[],
  hayAnteriores = false,
): PuntoSaldo[] {
  const cronologicos = [...movimientosDescendentes].reverse();
  const puntos: PuntoSaldo[] = [];

  if (hayAnteriores && cronologicos.length > 0) {
    const primero = cronologicos[0];
    const delta = primero.tipo_movimiento === "DEPOSITO" ? -primero.importe : primero.importe;
    const saldoPrevio = Math.round((primero.saldo_resultante + delta) * 100) / 100;
    puntos.push({ etiqueta: "Saldo previo", saldo: saldoPrevio, fecha: null });
  } else {
    puntos.push({ etiqueta: "Inicio", saldo: saldoInicial, fecha: null });
  }

  for (const mov of cronologicos) {
    puntos.push({
      etiqueta: mov.folio_operacion,
      saldo: mov.saldo_resultante,
      fecha: mov.fecha_hora,
    });
  }
  return puntos;
}

export function calcularRangoDias(
  dias: number,
  referencia: Date = new Date(),
): { desde: string; hasta: string } {
  const hasta = fechaHoyHermosillo(referencia);
  const desde = desplazarDiasIso(hasta, -(Math.max(1, dias) - 1));
  return { desde, hasta };
}
