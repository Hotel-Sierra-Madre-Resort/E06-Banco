import { describe, expect, it } from "vitest";

import {
  claveConsultaMovimientos,
  construirQueryMovimientosDesdeEstado,
  crearFiltrosMovimientosVacios,
  leerEstadoMovimientosDesdeQuery,
} from "@/lib/queryMovimientos";

describe("helpers de query URL para libro de movimientos", () => {
  it("hidrata estado válido desde query y descarta valores desconocidos o invertidos", () => {
    const estado = leerEstadoMovimientosDesdeQuery({
      q: "  recarga ",
      numero_cuenta: "6620318475",
      tipo_movimiento: "RETIRO",
      tipo_operacion: "TRANSFERENCIA",
      sistema_solicitante: "BCO",
      desde: "2026-11-01",
      hasta: "2026-11-30",
      limite: "25",
      pagina: "2",
      folio: "OP-2026-000101",
    });

    expect(estado).toEqual({
      filtros: {
        q: "recarga",
        numero_cuenta: "6620318475",
        tipo_movimiento: "RETIRO",
        tipo_operacion: "TRANSFERENCIA",
        sistema_solicitante: "BCO",
        desde: "2026-11-01",
        hasta: "2026-11-30",
      },
      limite: 25,
      desplazamiento: 25,
      folio: "OP-2026-000101",
    });

    const invalido = leerEstadoMovimientosDesdeQuery({
      q: "abc\0def",
      numero_cuenta: "12345",
      tipo_movimiento: "OTRO",
      tipo_operacion: "NINGUNO",
      sistema_solicitante: "XXX",
      desde: "2026-11-25",
      hasta: "2026-11-20",
      limite: "999",
      pagina: "0",
      folio: "invalido",
    });

    expect(invalido).toEqual({
      filtros: {
        q: "abcdef",
        numero_cuenta: "",
        tipo_movimiento: "",
        tipo_operacion: "",
        sistema_solicitante: "",
        desde: "2026-11-25",
        hasta: "",
      },
      limite: 100,
      desplazamiento: 0,
      folio: null,
    });
  });

  it("recorta q a 120 caracteres y exige exactamente 10 dígitos en numero_cuenta", () => {
    const largo = leerEstadoMovimientosDesdeQuery({ q: `  ${"x".repeat(140)} ` });
    expect(largo.filtros.q).toBe("x".repeat(120));

    expect(
      leerEstadoMovimientosDesdeQuery({ numero_cuenta: "123456789a" }).filtros.numero_cuenta,
    ).toBe("");
    expect(
      leerEstadoMovimientosDesdeQuery({ numero_cuenta: "12345678901" }).filtros.numero_cuenta,
    ).toBe("");
    expect(
      leerEstadoMovimientosDesdeQuery({ numero_cuenta: "0123456789" }).filtros.numero_cuenta,
    ).toBe("0123456789");
  });

  it("la clave del listado ignora el folio abierto", () => {
    const base = leerEstadoMovimientosDesdeQuery({ sistema_solicitante: "BCO", pagina: "2" });

    expect(claveConsultaMovimientos({ ...base, folio: "OP-2026-000101" })).toBe(
      claveConsultaMovimientos(base),
    );
    expect(claveConsultaMovimientos({ ...base, desplazamiento: 0 })).not.toBe(
      claveConsultaMovimientos(base),
    );
  });

  it("serializa solo filtros activos y omite valores predeterminados o cuenta incompleta", () => {
    expect(
      construirQueryMovimientosDesdeEstado({
        filtros: crearFiltrosMovimientosVacios(),
        limite: 100,
        desplazamiento: 0,
        folio: null,
      }),
    ).toEqual({});

    expect(
      construirQueryMovimientosDesdeEstado({
        filtros: {
          q: "  pago ",
          numero_cuenta: "66203",
          tipo_movimiento: "DEPOSITO",
          tipo_operacion: "DEPOSITO",
          sistema_solicitante: "BCO",
          desde: "2026-11-10",
          hasta: "2026-11-20",
        },
        limite: 50,
        desplazamiento: 100,
        folio: "OP-2026-000010",
      }),
    ).toEqual({
      q: "pago",
      tipo_movimiento: "DEPOSITO",
      tipo_operacion: "DEPOSITO",
      sistema_solicitante: "BCO",
      desde: "2026-11-10",
      hasta: "2026-11-20",
      limite: "50",
      pagina: "3",
      folio: "OP-2026-000010",
    });

    expect(
      construirQueryMovimientosDesdeEstado({
        filtros: {
          ...crearFiltrosMovimientosVacios(),
          numero_cuenta: "6620318475",
        },
        limite: 100,
        desplazamiento: 0,
        folio: null,
      }),
    ).toEqual({ numero_cuenta: "6620318475" });
  });
});
