import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";

import { usarSalud } from "@/composables/usarSalud";
import { INTERVALO_AUTO_REFRESCO_MS } from "@/composables/usarTransacciones";
import {
  TAMANOS_PAGINA,
  claveConsultaListado,
  construirQueryDesdeEstado,
  leerEstadoDesdeQuery,
  serializarQueryCanonica,
} from "@/lib/queryBitacora";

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

  it("recorta la búsqueda a 120 caracteres después de quitar espacios", () => {
    const estado = leerEstadoDesdeQuery({ q: `   ${"a".repeat(130)}` });

    expect(estado.filtros.q).toBe("a".repeat(120));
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
  });
});

function respuestaJson(cuerpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("usarSalud", () => {
  let desmontar: (() => void) | null = null;

  function montarSalud() {
    let api!: ReturnType<typeof usarSalud>;
    const Host = defineComponent({
      setup() {
        api = usarSalud();
        return {};
      },
      template: "<div />",
    });
    const wrapper = mount(Host);
    desmontar = () => wrapper.unmount();
    return { api, wrapper };
  }

  afterEach(() => {
    desmontar?.();
    desmontar = null;
    vi.restoreAllMocks();
  });

  it("con dos verificaciones encimadas gana la última y aborta la anterior", async () => {
    const senales: AbortSignal[] = [];
    const resolvedores: ((respuesta: Response) => void)[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((_url, init) => {
      senales.push(init?.signal as AbortSignal);
      return new Promise((resolve) => resolvedores.push(resolve));
    });

    const { api } = montarSalud();
    await flushPromises();
    const segunda = api.verificarSalud();

    expect(senales[0]?.aborted).toBe(true);
    resolvedores[1]?.(respuestaJson({ estatus: "ok", base_de_datos: "ok" }));
    await segunda;
    resolvedores[0]?.(respuestaJson({ error: "SERVICIO_NO_DISPONIBLE", mensaje: "x" }, 503));
    await flushPromises();

    expect(api.estadoSalud.value).toBe("en_linea");
  });

  it("al desmontar aborta la verificación en vuelo y no cambia el estado después", async () => {
    let senal: AbortSignal | undefined;
    let rechazar!: (causa: unknown) => void;
    vi.spyOn(globalThis, "fetch").mockImplementation((_url, init) => {
      senal = init?.signal as AbortSignal;
      return new Promise((_resolve, reject) => {
        rechazar = reject;
      });
    });

    const { api, wrapper } = montarSalud();
    await flushPromises();
    wrapper.unmount();
    desmontar = null;
    rechazar(new TypeError("Failed to fetch"));
    await flushPromises();

    expect(senal?.aborted).toBe(true);
    expect(api.estadoSalud.value).toBe("verificando");
  });

  it("un 429 del límite de tasa conserva el último estado conocido", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(respuestaJson({ estatus: "ok", base_de_datos: "ok" }))
      .mockResolvedValueOnce(
        respuestaJson({ error: "DEMASIADAS_SOLICITUDES", mensaje: "Espere" }, 429),
      );

    const { api } = montarSalud();
    await flushPromises();
    await api.verificarSalud();

    expect(api.estadoSalud.value).toBe("en_linea");
  });

  it("un 429 en la primera verificación no deja el indicador en 'verificando'", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      respuestaJson({ error: "DEMASIADAS_SOLICITUDES", mensaje: "Espere" }, 429),
    );

    const { api } = montarSalud();
    await flushPromises();

    expect(api.estadoSalud.value).toBe("en_linea");
  });

  it("no vuelve a 'verificando' al reverificar un estado ya conocido", async () => {
    let resolver!: (respuesta: Response) => void;
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(respuestaJson({ estatus: "ok", base_de_datos: "ok" }))
      .mockImplementationOnce(() => new Promise((resolve) => (resolver = resolve)));

    const { api } = montarSalud();
    await flushPromises();
    const verificacion = api.verificarSalud();

    expect(api.estadoSalud.value).toBe("en_linea");
    resolver(respuestaJson({ estatus: "ok", base_de_datos: "ok" }));
    await verificacion;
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

    const { api } = montarSalud();
    expect(api.estadoSalud.value).toBe("verificando");

    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(api.estadoSalud.value).toBe("en_linea");

    await api.verificarSalud();
    expect(api.estadoSalud.value).toBe("degradado");
  });
});
