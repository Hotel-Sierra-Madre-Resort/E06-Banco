import { describe, expect, it } from "vitest";

import {
  CODIGOS_RECHAZO,
  NOMBRES_SISTEMAS,
  ORIGENES_TRANSACCION,
  SISTEMAS_SOLICITANTES,
  etiquetaCargoAbono,
  etiquetaEstatus,
  etiquetaOrigen,
  etiquetaTipoMovimiento,
  etiquetaTipoOperacion,
  formatearFechaHoraTabla,
  formatearFechaSolo,
  formatearHoraActualizacion,
  formatearHoraSolo,
  formatearCargo,
  formatearImporte,
} from "@/lib/formato";

describe("formateadores del dominio", () => {
  it("formatea importes en pesos MXN con coma y dos decimales o guion largo", () => {
    expect(formatearImporte(16650)).toBe("$16,650.00");
    expect(formatearImporte(0.5)).toBe("$0.50");
    expect(formatearImporte(1234567.89)).toBe("$1,234,567.89");
    expect(formatearImporte(null)).toBe("—");
    expect(formatearCargo(1850)).toBe("-$1,850.00");
    expect(formatearCargo(null)).toBe("—");
    expect(formatearImporte(undefined)).toBe("—");
  });

  it("formatea fecha y hora en zona America/Hermosillo para la tabla y los formatos", () => {
    const isoHermosillo = "2026-11-15T09:04:12-07:00";
    expect(formatearFechaHoraTabla(isoHermosillo)).toBe("15 nov 2026 · 09:04");
    expect(formatearFechaSolo(isoHermosillo)).toBe("15/11/2026");
    expect(formatearHoraSolo(isoHermosillo)).toBe("09:04:12");

    // Un instante en UTC debe convertirse a -07:00 (Hermosillo)
    expect(formatearHoraSolo("2026-11-15T16:04:12Z")).toBe("09:04:12");

    expect(formatearFechaHoraTabla(null)).toBe("—");
    expect(formatearFechaSolo(null)).toBe("—");
    expect(formatearHoraSolo(null)).toBe("—");
  });

  it("devuelve etiquetas legibles para tipos de operación, estatus y movimientos", () => {
    expect(etiquetaTipoOperacion("DEPOSITO")).toBe("Depósito");
    expect(etiquetaTipoOperacion("RETIRO")).toBe("Retiro");
    expect(etiquetaTipoOperacion("TRANSFERENCIA")).toBe("Transferencia");

    expect(etiquetaEstatus("APROBADA")).toBe("Aprobada");
    expect(etiquetaEstatus("RECHAZADA")).toBe("Rechazada");

    expect(etiquetaTipoMovimiento("RETIRO")).toBe("Retiro");
    expect(etiquetaTipoMovimiento("DEPOSITO")).toBe("Depósito");
    expect(etiquetaCargoAbono("DEPOSITO")).toBe("Abono");
    expect(etiquetaCargoAbono("RETIRO")).toBe("Cargo");

    expect(SISTEMAS_SOLICITANTES).toEqual(["RES", "VST", "VGS", "SRE", "SPA", "GEE", "GJA", "CIO"]);
    expect(ORIGENES_TRANSACCION).toEqual([...SISTEMAS_SOLICITANTES, "BCO"]);
    expect(NOMBRES_SISTEMAS.BCO).toBe("Banco");
    expect(etiquetaOrigen("BCO")).toBe("Banco");
    expect(etiquetaOrigen("RES")).toBe("RES");
    expect(CODIGOS_RECHAZO).toEqual(["R01", "R02", "R03", "R04", "R05", "R06"]);
    expect(formatearHoraActualizacion(new Date("2026-11-15T16:04:12Z"))).toBe("09:04:12");
  });
});
