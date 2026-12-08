import { describe, expect, it } from "vitest";

import { INTERVALO_AUTO_REFRESCO_MS } from "@/composables/usarTransacciones";
import {
  claveConsultaListado,
  construirQueryDesdeEstado,
  leerEstadoDesdeQuery,
} from "@/lib/queryBitacora";
import { TAMANOS_PAGINA, serializarQueryCanonica } from "@/lib/queryUrl";

describe("helpers de query URL para bitácora", () => {
  it("expone los tamaños de página y el intervalo de auto-refresco esperados", () => {
    expect(TAMANOS_PAGINA).toEqual([25, 50, 100]);
    expect(INTERVALO_AUTO_REFRESCO_MS).toBe(15_000);
  });

  it("hidrata estado válido desde query y descarta valores desconocidos o invertidos", () => {
    const estado = leerEstadoDesdeQuery({
      q: "  SMR-142  ",
      estatus: "RECHAZADA",
      codigo_rechazo: "R03",
      tipo_operacion: "RETIRO",
      sistema_solicitante: "SPA",
      desde: "2026-11-01",
      hasta: "2026-11-30",
      limite: "25",
      pagina: "3",
      folio: "OP-2026-000101",
    });

    expect(estado).toEqual({
      filtros: {
        q: "SMR-142",
        estatus: "RECHAZADA",
        codigo_rechazo: "R03",
        tipo_operacion: "RETIRO",
        sistema_solicitante: "SPA",
        desde: "2026-11-01",
        hasta: "2026-11-30",
      },
      limite: 25,
      desplazamiento: 50,
      folio: "OP-2026-000101",
    });

    expect(
      leerEstadoDesdeQuery({ sistema_solicitante: "BCO" }).filtros.sistema_solicitante,
    ).toBe("BCO");

    const invalido = leerEstadoDesdeQuery({
      estatus: "APROBADA",
      codigo_rechazo: "R03",
      tipo_operacion: "OTRO",
      sistema_solicitante: "XXX",
      desde: "2026-11-25",
      hasta: "2026-11-20",
      limite: "999",
      pagina: "0",
      folio: "malo",
    });

    expect(invalido).toEqual({
      filtros: {
        q: "",
        estatus: "APROBADA",
        codigo_rechazo: "",
        tipo_operacion: "",
        sistema_solicitante: "",
        desde: "2026-11-25",
        hasta: "",
      },
      limite: 100,
      desplazamiento: 0,
      folio: null,
    });

    const sufijosYLimite = leerEstadoDesdeQuery({
      limite: "25abc",
      pagina: "2xyz",
    });
    expect(sufijosYLimite.limite).toBe(100);
    expect(sufijosYLimite.desplazamiento).toBe(0);

    const fueraDeRango = leerEstadoDesdeQuery({
      limite: "100",
      pagina: "999999",
    });
    expect(fueraDeRango.desplazamiento).toBe(0);
  });

  it("acepta solo fechas de calendario reales desde el año 1", () => {
    const fechas = (desde: string) => leerEstadoDesdeQuery({ desde }).filtros.desde;

    expect(fechas("2024-02-29")).toBe("2024-02-29");
    expect(fechas("0001-01-01")).toBe("0001-01-01");
    expect(fechas("9999-12-31")).toBe("9999-12-31");
    expect(fechas("0000-01-01")).toBe("");
    expect(fechas("2026-02-29")).toBe("");
    expect(fechas("2026-02-30")).toBe("");
    expect(fechas("2026-13-01")).toBe("");
    expect(fechas("2026-1-01")).toBe("");
    expect(leerEstadoDesdeQuery({ hasta: "0000-12-31" }).filtros.hasta).toBe("");
  });

  it("conserva un rango de un solo día", () => {
    const estado = leerEstadoDesdeQuery({ desde: "2026-11-20", hasta: "2026-11-20" });

    expect(estado.filtros.desde).toBe("2026-11-20");
    expect(estado.filtros.hasta).toBe("2026-11-20");
  });

  it("toma el primer valor de parámetros repetidos e ignora los nulos", () => {
    const estado = leerEstadoDesdeQuery({
      estatus: ["RECHAZADA", "APROBADA"],
      q: [null, "hotel"],
      limite: null,
    });

    expect(estado.filtros.estatus).toBe("RECHAZADA");
    expect(estado.filtros.q).toBe("");
    expect(estado.limite).toBe(100);
  });

  it("recorta la búsqueda a 120 caracteres después de quitar espacios y elimina bytes nulos", () => {
    const estado = leerEstadoDesdeQuery({ q: `   ${"a".repeat(130)}` });

    expect(estado.filtros.q).toBe("a".repeat(120));
    expect(leerEstadoDesdeQuery({ q: "abc\0def" }).filtros.q).toBe("abcdef");
  });

  it("admite el desplazamiento máximo exacto y descarta el siguiente", () => {
    expect(leerEstadoDesdeQuery({ pagina: "10001" }).desplazamiento).toBe(1_000_000);
    expect(leerEstadoDesdeQuery({ pagina: "10002" }).desplazamiento).toBe(0);
  });

  it("la clave del listado ignora el folio abierto", () => {
    const base = leerEstadoDesdeQuery({ estatus: "RECHAZADA", pagina: "2" });

    expect(claveConsultaListado({ ...base, folio: "OP-2026-000101" })).toBe(
      claveConsultaListado(base),
    );
    expect(claveConsultaListado({ ...base, desplazamiento: 0 })).not.toBe(
      claveConsultaListado(base),
    );
  });

  it("serializa query canónica sin colisiones de delimitadores & o =", () => {
    expect(serializarQueryCanonica({ q: "a&estatus=APROBADA" })).not.toBe(
      serializarQueryCanonica({ q: "a", estatus: "APROBADA" }),
    );
  });

  it("serializa solo filtros activos y valores no predeterminados", () => {
    expect(
      construirQueryDesdeEstado({
        filtros: {
          q: "",
          estatus: "",
          codigo_rechazo: "",
          tipo_operacion: "",
          sistema_solicitante: "",
          desde: "",
          hasta: "",
        },
        limite: 100,
        desplazamiento: 0,
        folio: null,
      }),
    ).toEqual({});

    expect(
      construirQueryDesdeEstado({
        filtros: {
          q: "  hotel ",
          estatus: "RECHAZADA",
          codigo_rechazo: "R01",
          tipo_operacion: "TRANSFERENCIA",
          sistema_solicitante: "RES",
          desde: "2026-11-10",
          hasta: "2026-11-20",
        },
        limite: 50,
        desplazamiento: 100,
        folio: "OP-2026-000010",
      }),
    ).toEqual({
      q: "hotel",
      estatus: "RECHAZADA",
      codigo_rechazo: "R01",
      tipo_operacion: "TRANSFERENCIA",
      sistema_solicitante: "RES",
      desde: "2026-11-10",
      hasta: "2026-11-20",
      limite: "50",
      pagina: "3",
      folio: "OP-2026-000010",
    });

    expect(
      construirQueryDesdeEstado({
        filtros: {
          q: "",
          estatus: "APROBADA",
          codigo_rechazo: "R03",
          tipo_operacion: "",
          sistema_solicitante: "",
          desde: "",
          hasta: "",
        },
        limite: 100,
        desplazamiento: 0,
        folio: null,
      }),
    ).toEqual({ estatus: "APROBADA" });
  });
});
