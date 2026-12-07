import { describe, expect, it } from "vitest";

import type { MovimientoCuenta } from "@/api/cuentas";
import { calcularRangoDias, completarSerieDiaria, construirSerieSaldo } from "@/lib/series";

describe("utilidades de series", () => {
  it("completarSerieDiaria rellena huecos entre fechas y respeta rango explícito", () => {
    const serie = completarSerieDiaria(
      [
        { fecha: "2026-11-25", aprobadas: 6, rechazadas: 4 },
        { fecha: "2026-11-27", aprobadas: 3, rechazadas: 2 },
      ],
      "2026-11-24",
      "2026-11-28",
    );

    expect(serie).toEqual([
      { fecha: "2026-11-24", aprobadas: 0, rechazadas: 0 },
      { fecha: "2026-11-25", aprobadas: 6, rechazadas: 4 },
      { fecha: "2026-11-26", aprobadas: 0, rechazadas: 0 },
      { fecha: "2026-11-27", aprobadas: 3, rechazadas: 2 },
      { fecha: "2026-11-28", aprobadas: 0, rechazadas: 0 },
    ]);
  });

  it("completarSerieDiaria maneja arreglo vacío con y sin rango", () => {
    expect(completarSerieDiaria([])).toEqual([]);
    expect(completarSerieDiaria([], "2026-11-01", "2026-11-02")).toEqual([
      { fecha: "2026-11-01", aprobadas: 0, rechazadas: 0 },
      { fecha: "2026-11-02", aprobadas: 0, rechazadas: 0 },
    ]);
  });

  it("construirSerieSaldo ordena cronológicamente y maneja 0, 1 y varios movimientos", () => {
    expect(construirSerieSaldo(5000, [])).toEqual([{ etiqueta: "Inicio", saldo: 5000, fecha: null }]);

    const mov1: MovimientoCuenta = {
      folio_operacion: "OP-2026-000010",
      fecha_hora: "2026-11-25T10:00:00-07:00",
      tipo_movimiento: "RETIRO",
      tipo_operacion: "RETIRO",
      importe: 500,
      saldo_resultante: 4500,
      contraparte: null,
      sistema_solicitante: "RES",
      concepto: "Retiro",
    };
    const mov2: MovimientoCuenta = {
      ...mov1,
      folio_operacion: "OP-2026-000011",
      fecha_hora: "2026-11-26T12:00:00-07:00",
      tipo_movimiento: "DEPOSITO",
      tipo_operacion: "DEPOSITO",
      importe: 250,
      saldo_resultante: 4750,
      concepto: "Depósito",
    };

    expect(construirSerieSaldo(5000, [mov1])).toEqual([
      { etiqueta: "Inicio", saldo: 5000, fecha: null },
      { etiqueta: "OP-2026-000010", saldo: 4500, fecha: "2026-11-25T10:00:00-07:00" },
    ]);

    // La API entrega descendente ([mov2, mov1]); la serie de evolución va ascendente.
    expect(construirSerieSaldo(5000, [mov2, mov1])).toEqual([
      { etiqueta: "Inicio", saldo: 5000, fecha: null },
      { etiqueta: "OP-2026-000010", saldo: 4500, fecha: "2026-11-25T10:00:00-07:00" },
      { etiqueta: "OP-2026-000011", saldo: 4750, fecha: "2026-11-26T12:00:00-07:00" },
    ]);

    // En resultados paginados (con movimientos anteriores fuera de la página), parte del saldo previo.
    expect(construirSerieSaldo(50000, [mov2, mov1], true)).toEqual([
      { etiqueta: "Saldo previo", saldo: 5000, fecha: null },
      { etiqueta: "OP-2026-000010", saldo: 4500, fecha: "2026-11-25T10:00:00-07:00" },
      { etiqueta: "OP-2026-000011", saldo: 4750, fecha: "2026-11-26T12:00:00-07:00" },
    ]);

    expect(construirSerieSaldo(50000, [mov2], true)).toEqual([
      { etiqueta: "Saldo previo", saldo: 4500, fecha: null },
      { etiqueta: "OP-2026-000011", saldo: 4750, fecha: "2026-11-26T12:00:00-07:00" },
    ]);
  });

  it("calcularRangoDias calcula Hoy, 7 días y 30 días en hora de Hermosillo", () => {
    const referencia = new Date("2026-12-01T02:00:00Z"); // 2026-11-30 19:00 en Hermosillo (-07:00)

    expect(calcularRangoDias(1, referencia)).toEqual({ desde: "2026-11-30", hasta: "2026-11-30" });
    expect(calcularRangoDias(7, referencia)).toEqual({ desde: "2026-11-24", hasta: "2026-11-30" });
    expect(calcularRangoDias(30, referencia)).toEqual({ desde: "2026-11-01", hasta: "2026-11-30" });
  });
});
