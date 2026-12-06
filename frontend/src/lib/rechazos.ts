import type { CodigoRechazo } from "@/api/transacciones";

export const PISTAS_RECHAZO: Record<CodigoRechazo, string> = {
  R01: "Usa como origen una cuenta ACTIVA de tu sistema; la 3514126810 está inactiva a propósito.",
  R02: "Revisa que la cuenta destino exista, esté activa y tenga 10 dígitos.",
  R03: "La cuenta de saldo bajo tiene $100.00; para pruebas aprobadas usa la cuenta con fondos.",
  R04: "titular_origen debe coincidir con el titular de la cuenta (acentos y mayúsculas no importan).",
  R05: "Error técnico al aplicar movimientos; se revierte sin tocar saldos (por ejemplo, desborde de saldo en NUMERIC(12,2)).",
  R06: "Revisa campos obligatorios, importe > 0 con máx. 2 decimales y que el prefijo del folio coincida con el sistema.",
};

export function pistaRechazo(codigo: CodigoRechazo): string {
  return PISTAS_RECHAZO[codigo];
}
