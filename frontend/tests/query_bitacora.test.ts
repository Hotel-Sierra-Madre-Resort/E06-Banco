import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";

import { usarSalud } from "@/composables/usarSalud";
import {
  INTERVALO_AUTO_REFRESCO_MS,
  TAMANOS_PAGINA,
  construirQueryDesdeEstado,
  leerEstadoDesdeQuery,
} from "@/composables/usarTransacciones";
import { serializarQueryCanonica } from "@/lib/queryBitacora";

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
  });
});

describe("usarSalud", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("cambia de verificando a en_linea y a degradado según /api/salud", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ estatus: "ok", base_de_datos: "ok" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "SERVICIO_NO_DISPONIBLE", mensaje: "Caída" }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      );

    let api!: ReturnType<typeof usarSalud>;
    const Host = defineComponent({
      setup() {
        api = usarSalud();
        return {};
      },
      template: "<div />",
    });

    mount(Host);
    expect(api.estadoSalud.value).toBe("verificando");

    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(api.estadoSalud.value).toBe("en_linea");

    await api.verificarSalud();
    expect(api.estadoSalud.value).toBe("degradado");
  });
});
