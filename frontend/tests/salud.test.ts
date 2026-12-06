import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defineComponent } from "vue";

import { usarSalud } from "@/composables/usarSalud";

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

  it("un 429 del límite de tasa conserva 'en_linea'", async () => {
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
      .mockResolvedValueOnce(respuestaJson({ estatus: "ok", base_de_datos: "ok" }))
      .mockResolvedValueOnce(
        respuestaJson({ error: "SERVICIO_NO_DISPONIBLE", mensaje: "Caída" }, 503),
      );

    const { api } = montarSalud();
    expect(api.estadoSalud.value).toBe("verificando");

    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(api.estadoSalud.value).toBe("en_linea");

    await api.verificarSalud();
    expect(api.estadoSalud.value).toBe("degradado");
  });

  it("un 429 después de una caída conserva 'degradado'", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(respuestaJson({ error: "SERVICIO_NO_DISPONIBLE", mensaje: "x" }, 503))
      .mockResolvedValueOnce(
        respuestaJson({ error: "DEMASIADAS_SOLICITUDES", mensaje: "Espere" }, 429),
      );

    const { api } = montarSalud();
    await flushPromises();
    await api.verificarSalud();

    expect(api.estadoSalud.value).toBe("degradado");
  });

  it("una respuesta 'ok' vieja no tapa una caída reciente", async () => {
    const resolvedores: ((respuesta: Response) => void)[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(
      () => new Promise((resolve) => resolvedores.push(resolve)),
    );

    const { api } = montarSalud();
    await flushPromises();
    const segunda = api.verificarSalud();
    resolvedores[1]?.(respuestaJson({ error: "SERVICIO_NO_DISPONIBLE", mensaje: "x" }, 503));
    await segunda;
    resolvedores[0]?.(respuestaJson({ estatus: "ok", base_de_datos: "ok" }));
    await flushPromises();

    expect(api.estadoSalud.value).toBe("degradado");
  });
});
