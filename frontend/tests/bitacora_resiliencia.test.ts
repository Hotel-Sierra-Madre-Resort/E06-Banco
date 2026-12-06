import { flushPromises } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

import {
  crearTransaccion,
  listadoDeUno,
  llamadasSalud,
  llamadasTransacciones,
  respuestaJson,
  simularApi,
  usarEntornoBitacora,
} from "./helpers/bitacora";

describe("BitacoraVista — resiliencia, concurrencia y Auto 15s (IG 6.1)", () => {
  const { montarConRuta, desmontarActual } = usarEntornoBitacora();

  it("cancela la petición anterior en vuelo mediante AbortController al cambiar un filtro", async () => {
    const senales: AbortSignal[] = [];

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      if (String(url) === "/api/salud") {
        return Promise.resolve(respuestaJson({ estatus: "ok", base_de_datos: "ok" }));
      }
      const signal = init?.signal as AbortSignal;
      senales.push(signal);

      if (senales.length === 1) {
        return new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        });
      }

      return Promise.resolve(
        respuestaJson({
          total: 1,
          limite: 100,
          desplazamiento: 0,
          transacciones: [crearTransaccion({ folio_operacion: "OP-2026-000999" })],
        }),
      );
    });

    const { wrapper } = await montarConRuta();
    await flushPromises();

    expect(senales[0]?.aborted).toBe(false);

    await wrapper.get('select[data-testid="filtro-estatus"]').setValue("APROBADA");
    await flushPromises();

    expect(llamadasTransacciones(fetchMock)).toHaveLength(2);
    expect(senales[0]?.aborted).toBe(true);
    expect(wrapper.text()).toContain("OP-2026-000999");
  });

  it("muestra alerta de error, salud degradada y permite reintentar cuando la API responde 503", async () => {
    let intento = 0;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") {
        return intento === 0
          ? respuestaJson({ error: "SERVICIO_NO_DISPONIBLE", mensaje: "BD caída" }, 503)
          : respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      }
      intento += 1;
      if (intento === 1) {
        return respuestaJson(
          {
            error: "SERVICIO_NO_DISPONIBLE",
            mensaje: "El servicio no está disponible; intente de nuevo más tarde.",
          },
          503,
        );
      }
      return respuestaJson(listadoDeUno());
    });

    const { wrapper } = await montarConRuta();
    await flushPromises();

    expect(wrapper.text()).toContain("El servicio no está disponible");
    expect(wrapper.get('[data-testid="estado-salud"]').text()).toContain("Sin conexión");

    await wrapper.get('button[data-testid="boton-actualizar"]').trigger("click");
    await flushPromises();

    expect(llamadasTransacciones(fetchMock)).toHaveLength(2);
    expect(wrapper.get('[data-testid="estado-salud"]').text()).toContain("En línea");
    expect(wrapper.text()).toContain("OP-2026-000101");
  });

  it("soporta Auto 15s y omite ticks cuando la pestaña está oculta", async () => {
    const fetchMock = simularApi();

    const { wrapper } = await montarConRuta();
    await flushPromises();
    expect(llamadasTransacciones(fetchMock)).toHaveLength(1);

    const btnAuto = wrapper.get('button[data-testid="boton-auto-refresco"]');
    expect(btnAuto.attributes("aria-pressed")).toBe("false");

    await btnAuto.trigger("click");
    expect(btnAuto.attributes("aria-pressed")).toBe("true");

    await vi.advanceTimersByTimeAsync(15_000);
    await flushPromises();
    expect(llamadasTransacciones(fetchMock)).toHaveLength(2);

    Object.defineProperty(document, "visibilityState", {
      value: "hidden",
      configurable: true,
    });
    await vi.advanceTimersByTimeAsync(15_000);
    await flushPromises();
    expect(llamadasTransacciones(fetchMock)).toHaveLength(2);

    Object.defineProperty(document, "visibilityState", {
      value: "visible",
      configurable: true,
    });
    await btnAuto.trigger("click");
    expect(btnAuto.attributes("aria-pressed")).toBe("false");
  });

  it("con Auto 15s también reverifica la salud y refleja la caída de la base", async () => {
    let saludOk = true;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") {
        return saludOk
          ? respuestaJson({ estatus: "ok", base_de_datos: "ok" })
          : respuestaJson({ error: "SERVICIO_NO_DISPONIBLE", mensaje: "BD caída" }, 503);
      }
      return respuestaJson(listadoDeUno());
    });

    const { wrapper } = await montarConRuta();
    await flushPromises();
    expect(wrapper.get('[data-testid="estado-salud"]').text()).toContain("En línea");

    await wrapper.get('button[data-testid="boton-auto-refresco"]').trigger("click");
    saludOk = false;
    await vi.advanceTimersByTimeAsync(15_000);
    await flushPromises();

    expect(llamadasSalud(fetchMock)).toBe(2);
    expect(wrapper.get('[data-testid="estado-salud"]').text()).toContain("Sin conexión");
  });

  it("al apagar Auto 15s deja de consultar", async () => {
    const fetchMock = simularApi();

    const { wrapper } = await montarConRuta();
    await flushPromises();
    const btnAuto = wrapper.get('button[data-testid="boton-auto-refresco"]');
    await btnAuto.trigger("click");
    await btnAuto.trigger("click");

    await vi.advanceTimersByTimeAsync(45_000);
    await flushPromises();

    expect(llamadasTransacciones(fetchMock)).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("Auto 15s omite el ciclo si hay una carga en curso o una búsqueda pendiente", async () => {
    let colgar = false;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      if (String(url) === "/api/salud") {
        return Promise.resolve(respuestaJson({ estatus: "ok", base_de_datos: "ok" }));
      }
      if (colgar) return new Promise<Response>(() => {});
      return Promise.resolve(respuestaJson(listadoDeUno()));
    });

    const { wrapper } = await montarConRuta();
    await flushPromises();
    await wrapper.get('button[data-testid="boton-auto-refresco"]').trigger("click");

    await vi.advanceTimersByTimeAsync(14_900);
    await wrapper.get('input[data-testid="filtro-q"]').setValue("a");
    await vi.advanceTimersByTimeAsync(100);
    await flushPromises();
    expect(llamadasTransacciones(fetchMock)).toHaveLength(1);
    expect(llamadasSalud(fetchMock)).toBe(1);

    await vi.advanceTimersByTimeAsync(200);
    await flushPromises();
    expect(llamadasTransacciones(fetchMock)).toHaveLength(2);

    colgar = true;
    await wrapper.get('select[data-testid="filtro-estatus"]').setValue("APROBADA");
    await flushPromises();
    expect(llamadasTransacciones(fetchMock)).toHaveLength(3);

    await vi.advanceTimersByTimeAsync(30_000);
    await flushPromises();
    expect(llamadasTransacciones(fetchMock)).toHaveLength(3);
  });

  it("al desmontar cancela la carga en vuelo, el auto-refresco y la búsqueda pendiente", async () => {
    let senalPendiente: AbortSignal | undefined;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      if (String(url) === "/api/salud") {
        return Promise.resolve(respuestaJson({ estatus: "ok", base_de_datos: "ok" }));
      }
      if (llamadasTransacciones(fetchMock).length === 2) {
        senalPendiente = init?.signal as AbortSignal;
        return new Promise<Response>(() => {});
      }
      return Promise.resolve(respuestaJson(listadoDeUno()));
    });

    const { wrapper } = await montarConRuta();
    await flushPromises();
    await wrapper.get('button[data-testid="boton-auto-refresco"]').trigger("click");
    await wrapper.get('select[data-testid="filtro-estatus"]').setValue("APROBADA");
    await wrapper.get('input[data-testid="filtro-q"]').setValue("pendiente");

    desmontarActual();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(senalPendiente?.aborted).toBe(true);
    expect(llamadasTransacciones(fetchMock)).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("descarta una respuesta vieja que llega después de la nueva", async () => {
    const resolvedores: ((respuesta: Response) => void)[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      if (String(url) === "/api/salud") {
        return Promise.resolve(respuestaJson({ estatus: "ok", base_de_datos: "ok" }));
      }
      return new Promise((resolve) => resolvedores.push(resolve));
    });

    const { wrapper } = await montarConRuta();
    await flushPromises();
    await wrapper.get('select[data-testid="filtro-estatus"]').setValue("APROBADA");
    await flushPromises();

    resolvedores[1]?.(
      respuestaJson(listadoDeUno(crearTransaccion({ folio_operacion: "OP-2026-000002" }))),
    );
    await flushPromises();
    resolvedores[0]?.(
      respuestaJson(listadoDeUno(crearTransaccion({ folio_operacion: "OP-2026-000001" }))),
    );
    await flushPromises();

    expect(wrapper.text()).toContain("OP-2026-000002");
    expect(wrapper.text()).not.toContain("OP-2026-000001");
  });

  it("ante un error de red muestra el aviso y Reintentar vuelve a consultar", async () => {
    let caido = true;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (caido) throw new TypeError("Failed to fetch");
      return String(url) === "/api/salud"
        ? respuestaJson({ estatus: "ok", base_de_datos: "ok" })
        : respuestaJson(listadoDeUno());
    });

    const { wrapper } = await montarConRuta();
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain(
      "No se pudo conectar con el servicio del Banco.",
    );
    expect(wrapper.get('[data-testid="estado-salud"]').text()).toContain("Sin conexión");

    caido = false;
    await wrapper.get('button[data-testid="boton-reintentar"]').trigger("click");
    await flushPromises();

    expect(llamadasTransacciones(fetchMock)).toHaveLength(2);
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="estado-salud"]').text()).toContain("En línea");
  });

  it("una carga abortada no apaga 'cargando' mientras la nueva sigue en vuelo", async () => {
    let peticiones = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      if (String(url) === "/api/salud") {
        return Promise.resolve(respuestaJson({ estatus: "ok", base_de_datos: "ok" }));
      }
      peticiones += 1;
      if (peticiones === 1) return Promise.resolve(respuestaJson(listadoDeUno()));
      return new Promise((_resolve, reject) => {
        (init?.signal as AbortSignal).addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    });

    const { wrapper } = await montarConRuta();
    await flushPromises();
    await wrapper.get('select[data-testid="filtro-estatus"]').setValue("APROBADA");
    await wrapper.get('select[data-testid="filtro-tipo"]').setValue("RETIRO");
    await flushPromises();

    const actualizar = wrapper.get('button[data-testid="boton-actualizar"]');
    expect(actualizar.attributes("disabled")).toBeDefined();
  });

  it("un 503 viejo que llega tarde no muestra la alerta", async () => {
    const resolvedores: ((respuesta: Response) => void)[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      if (String(url) === "/api/salud") {
        return Promise.resolve(respuestaJson({ estatus: "ok", base_de_datos: "ok" }));
      }
      return new Promise((resolve) => resolvedores.push(resolve));
    });

    const { wrapper } = await montarConRuta();
    await flushPromises();
    await wrapper.get('select[data-testid="filtro-estatus"]').setValue("APROBADA");
    resolvedores[1]?.(respuestaJson(listadoDeUno()));
    await flushPromises();
    resolvedores[0]?.(respuestaJson({ error: "SERVICIO_NO_DISPONIBLE", mensaje: "viejo" }, 503));
    await flushPromises();

    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
  });
});
