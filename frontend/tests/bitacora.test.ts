import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import type { ListadoTransacciones, ResumenTransaccion } from "@/api/transacciones";
import { descargadorCsv } from "@/lib/csv";
import { descargadorPdf } from "@/lib/pdf";
import BitacoraVista from "@/pages/BitacoraVista.vue";

function crearTransaccion(sobreescritura: Partial<ResumenTransaccion> = {}): ResumenTransaccion {
  return {
    folio_operacion: "OP-2026-000101",
    folio_solicitud: "RES-2026-000001",
    fecha_hora: "2026-11-15T09:04:12-07:00",
    tipo_operacion: "TRANSFERENCIA",
    cuenta_origen: "3514126802",
    cuenta_destino: "8103021410",
    importe: 16650.0,
    estatus: "APROBADA",
    codigo_rechazo: null,
    sistema_solicitante: "RES",
    concepto: "Pago reservación SMR-2026-00142",
    ...sobreescritura,
  };
}

function respuestaJson(cuerpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function montarConRuta(rutaInicial = "/") {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/", name: "transacciones", component: BitacoraVista }],
  });
  await router.push(rutaInicial);
  await router.isReady();
  const wrapper = mount(BitacoraVista, { global: { plugins: [router] } });
  return { wrapper, router };
}

function llamadasTransacciones(fetchMock: { mock: { calls: unknown[][] } }): string[] {
  return fetchMock.mock.calls
    .map((call: unknown[]) => String(call[0]))
    .filter((url: string) => url.startsWith("/api/transacciones"));
}

describe("BitacoraVista (IG 6.1)", () => {
  const descriptorClipboardOriginal = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  const descriptorVisibilityOriginal = Object.getOwnPropertyDescriptor(document, "visibilityState");

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (descriptorClipboardOriginal) {
      Object.defineProperty(navigator, "clipboard", descriptorClipboardOriginal);
    } else {
      Reflect.deleteProperty(navigator, "clipboard");
    }
    if (descriptorVisibilityOriginal) {
      Object.defineProperty(document, "visibilityState", descriptorVisibilityOriginal);
    } else {
      Reflect.deleteProperty(document, "visibilityState");
    }
  });

  it("consulta /api/salud y /api/transacciones al cargar, renderiza columnas, badges, salud y hora", async () => {
    const listado: ListadoTransacciones = {
      total: 2,
      limite: 100,
      desplazamiento: 0,
      transacciones: [
        crearTransaccion(),
        crearTransaccion({
          folio_operacion: "OP-2026-000102",
          folio_solicitud: "SPA-2026-000009",
          tipo_operacion: "RETIRO",
          cuenta_origen: "7448067658",
          cuenta_destino: null,
          importe: 3800.5,
          estatus: "RECHAZADA",
          codigo_rechazo: "R03",
          sistema_solicitante: "SPA",
        }),
      ],
    };

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") {
        return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      }
      return respuestaJson(listado);
    });

    const { wrapper } = await montarConRuta();
    await flushPromises();

    const llamadas = llamadasTransacciones(fetchMock);
    expect(llamadas).toEqual(["/api/transacciones?limite=100&desplazamiento=0"]);

    expect(wrapper.text()).toContain("Solo lectura");
    expect(wrapper.get('[data-testid="estado-salud"]').text()).toContain("En línea");
    expect(wrapper.get('[data-testid="ultima-actualizacion"]').text()).toMatch(
      /Actualizado \d{2}:\d{2}:\d{2}/,
    );
    expect(wrapper.text()).toContain("2 registros");
    expect(wrapper.text()).toContain("OP-2026-000101");
    expect(wrapper.text()).toContain("$16,650.00");
    expect(wrapper.text()).toContain("Aprobada");
    expect(wrapper.text()).toContain("Rechazada · R03");
    expect(wrapper.text()).toContain("$3,800.50");
    expect(wrapper.text()).toContain("15 nov 2026 · 09:04");

    const celdasSegundaFila = wrapper.findAll("tbody tr")[1]?.findAll("td");
    expect(celdasSegundaFila?.[5]?.text()).toBe("—");
  });

  it("filtra por búsqueda con debounce, selects, código de rechazo y fechas y sincroniza URL", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") {
        return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      }
      return respuestaJson({
        total: 0,
        limite: 100,
        desplazamiento: 0,
        transacciones: [],
      });
    });

    const { wrapper, router } = await montarConRuta();
    await flushPromises();

    const inputBusqueda = wrapper.get('input[data-testid="filtro-q"]');
    await inputBusqueda.setValue("SMR-142");
    expect(llamadasTransacciones(fetchMock)).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(320);
    await flushPromises();

    expect(llamadasTransacciones(fetchMock)).toHaveLength(2);
    expect(llamadasTransacciones(fetchMock)[1]).toContain("q=SMR-142");

    await wrapper.get('select[data-testid="filtro-estatus"]').setValue("RECHAZADA");
    await flushPromises();

    await wrapper.get('select[data-testid="filtro-codigo-rechazo"]').setValue("R03");
    await flushPromises();

    await wrapper.get('input[data-testid="filtro-desde"]').setValue("2026-11-01");
    await flushPromises();
    await wrapper.get('input[data-testid="filtro-hasta"]').setValue("2026-11-30");
    await flushPromises();

    await wrapper.get('select[data-testid="filtro-tipo"]').setValue("RETIRO");
    await flushPromises();
    await wrapper.get('select[data-testid="filtro-sistema"]').setValue("RES");
    await flushPromises();

    const ultimaLlamada = llamadasTransacciones(fetchMock).at(-1) ?? "";
    expect(ultimaLlamada).toContain("q=SMR-142");
    expect(ultimaLlamada).toContain("estatus=RECHAZADA");
    expect(ultimaLlamada).toContain("codigo_rechazo=R03");
    expect(ultimaLlamada).toContain("desde=2026-11-01");
    expect(ultimaLlamada).toContain("hasta=2026-11-30");
    expect(ultimaLlamada).toContain("tipo_operacion=RETIRO");
    expect(ultimaLlamada).toContain("sistema_solicitante=RES");
    expect(router.currentRoute.value.query).toEqual({
      q: "SMR-142",
      estatus: "RECHAZADA",
      codigo_rechazo: "R03",
      tipo_operacion: "RETIRO",
      sistema_solicitante: "RES",
      desde: "2026-11-01",
      hasta: "2026-11-30",
    });

    // Al cambiar a APROBADA limpia y deshabilita codigo_rechazo
    await wrapper.get('select[data-testid="filtro-estatus"]').setValue("APROBADA");
    await flushPromises();
    const selectCodigo = wrapper.get('select[data-testid="filtro-codigo-rechazo"]');
    expect(selectCodigo.attributes("disabled")).toBeDefined();
    expect((selectCodigo.element as HTMLSelectElement).value).toBe("");
    expect(router.currentRoute.value.query.codigo_rechazo).toBeUndefined();

    expect(wrapper.text()).toContain("No hay transacciones que coincidan");
    await wrapper.get('button[data-testid="boton-limpiar-filtros"]').trigger("click");
    await flushPromises();

    expect(llamadasTransacciones(fetchMock).at(-1)).toBe(
      "/api/transacciones?limite=100&desplazamiento=0",
    );
    expect(router.currentRoute.value.query).toEqual({});
  });

  it("hidrata filtros, página y modal directamente desde los query params de la URL", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const textoUrl = String(url);
      if (textoUrl === "/api/salud") {
        return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      }
      if (textoUrl === "/api/transacciones/OP-2026-000101") {
        return respuestaJson({
          ...crearTransaccion(),
          titular_origen: "Mariana Salcido Ruiz",
          motivo_rechazo: null,
          fecha_hora_solicitud: "2026-11-15T09:04:10-07:00",
          movimientos: [],
        });
      }
      return respuestaJson({
        total: 40,
        limite: 25,
        desplazamiento: 25,
        transacciones: [crearTransaccion()],
      });
    });

    const { wrapper } = await montarConRuta(
      "/?estatus=RECHAZADA&codigo_rechazo=R03&desde=2026-11-01&hasta=2026-11-30&limite=25&pagina=2&folio=OP-2026-000101",
    );
    await flushPromises();

    const llamadas = llamadasTransacciones(fetchMock);
    const llamadaListado = llamadas.find((u) => u.startsWith("/api/transacciones?"));
    expect(llamadaListado).toBeDefined();
    expect(llamadaListado).toContain("estatus=RECHAZADA");
    expect(llamadaListado).toContain("codigo_rechazo=R03");
    expect(llamadaListado).toContain("desde=2026-11-01");
    expect(llamadaListado).toContain("hasta=2026-11-30");
    expect(llamadaListado).toContain("limite=25");
    expect(llamadaListado).toContain("desplazamiento=25");
    expect(llamadas).toContain("/api/transacciones/OP-2026-000101");
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true);
  });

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

  it("permite cambiar tamaño de página y navegar entre páginas", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const texto = String(url);
      if (texto === "/api/salud") {
        return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      }
      if (texto.includes("desplazamiento=25")) {
        return respuestaJson({
          total: 60,
          limite: 25,
          desplazamiento: 25,
          transacciones: [crearTransaccion({ folio_operacion: "OP-2026-000201" })],
        });
      }
      return respuestaJson({
        total: 60,
        limite: 100,
        desplazamiento: 0,
        transacciones: [crearTransaccion()],
      });
    });

    const { wrapper, router } = await montarConRuta();
    await flushPromises();

    await wrapper.get('select[data-testid="selector-limite"]').setValue("25");
    await flushPromises();
    expect(llamadasTransacciones(fetchMock).at(-1)).toBe(
      "/api/transacciones?limite=25&desplazamiento=0",
    );
    expect(router.currentRoute.value.query.limite).toBe("25");

    const btnSiguiente = wrapper.get('button[data-testid="paginacion-siguiente"]');
    const btnAnterior = wrapper.get('button[data-testid="paginacion-anterior"]');
    expect(btnAnterior.attributes("disabled")).toBeDefined();

    await btnSiguiente.trigger("click");
    await flushPromises();

    expect(llamadasTransacciones(fetchMock).at(-1)).toBe(
      "/api/transacciones?limite=25&desplazamiento=25",
    );
    expect(router.currentRoute.value.query.pagina).toBe("2");
    expect(wrapper.text()).toContain("OP-2026-000201");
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
      return respuestaJson({
        total: 1,
        limite: 100,
        desplazamiento: 0,
        transacciones: [crearTransaccion()],
      });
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
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") {
        return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      }
      return respuestaJson({
        total: 1,
        limite: 100,
        desplazamiento: 0,
        transacciones: [crearTransaccion()],
      });
    });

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

  it("deshabilita exportaciones sin registros y permite copiar CSV, descargar CSV, exportar PDF y copiar folio de fila", async () => {
    let fase = 0;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") {
        return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      }
      fase += 1;
      if (fase === 1) {
        return respuestaJson({
          total: 0,
          limite: 100,
          desplazamiento: 0,
          transacciones: [],
        });
      }
      return respuestaJson({
        total: 1,
        limite: 100,
        desplazamiento: 0,
        transacciones: [crearTransaccion()],
      });
    });

    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true,
    });
    const savePdfSpy = vi.spyOn(descargadorPdf, "guardar").mockImplementation(() => {});
    const saveCsvSpy = vi.spyOn(descargadorCsv, "guardar").mockImplementation(() => {});

    const { wrapper } = await montarConRuta();
    await flushPromises();

    const btnCopiarCsv = wrapper.get('button[data-testid="boton-copiar-csv"]');
    const btnDescargarCsv = wrapper.get('button[data-testid="boton-descargar-csv"]');
    const btnPdf = wrapper.get('button[data-testid="boton-exportar-pdf"]');
    expect(btnCopiarCsv.attributes("disabled")).toBeDefined();
    expect(btnDescargarCsv.attributes("disabled")).toBeDefined();
    expect(btnPdf.attributes("disabled")).toBeDefined();

    await wrapper.get('select[data-testid="filtro-estatus"]').setValue("APROBADA");
    await flushPromises();

    await btnCopiarCsv.trigger("click");
    await flushPromises();
    expect(writeTextMock).toHaveBeenCalledTimes(1);
    expect(btnCopiarCsv.text()).toContain("Copiado");

    await btnDescargarCsv.trigger("click");
    await flushPromises();
    expect(saveCsvSpy).toHaveBeenCalledTimes(1);
    expect(String(saveCsvSpy.mock.calls[0]?.[1])).toMatch(
      /^bitacora_transacciones_\d{4}-\d{2}-\d{2}\.csv$/,
    );

    await btnPdf.trigger("click");
    await flushPromises();
    expect(savePdfSpy).toHaveBeenCalledTimes(1);
    expect(String(savePdfSpy.mock.calls[0]?.[1])).toMatch(
      /^bitacora_transacciones_\d{4}-\d{2}-\d{2}\.pdf$/,
    );

    // Copiar folio desde la fila NO abre el modal
    await wrapper.get('button[data-testid="copiar-folio-OP-2026-000101"]').trigger("click");
    await flushPromises();
    expect(writeTextMock).toHaveBeenLastCalledWith("OP-2026-000101");
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    expect(llamadasTransacciones(fetchMock)).toHaveLength(2);
  });

  it("limpia solo q sin disparar una segunda petición por debounce residual", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") {
        return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      }
      return respuestaJson({
        total: 1,
        limite: 100,
        desplazamiento: 0,
        transacciones: [crearTransaccion()],
      });
    });

    const { wrapper } = await montarConRuta();
    await flushPromises();
    expect(llamadasTransacciones(fetchMock)).toHaveLength(1);

    await wrapper.get('input[data-testid="filtro-q"]').setValue("Mariana");
    await vi.advanceTimersByTimeAsync(320);
    await flushPromises();
    expect(llamadasTransacciones(fetchMock)).toHaveLength(2);

    await wrapper.get('button[data-testid="boton-limpiar-filtros-barra"]').trigger("click");
    await flushPromises();
    await vi.advanceTimersByTimeAsync(350);
    await flushPromises();

    expect(llamadasTransacciones(fetchMock)).toHaveLength(3);
    expect(llamadasTransacciones(fetchMock)[2]).toBe(
      "/api/transacciones?limite=100&desplazamiento=0",
    );
  });

  it("muestra Mostrando 0 cuando la página solicitada excede el total y cancela debounce al navegar", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const texto = String(url);
      if (texto === "/api/salud") {
        return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      }
      if (texto.includes("desplazamiento=400")) {
        return respuestaJson({
          total: 10,
          limite: 100,
          desplazamiento: 400,
          transacciones: [],
        });
      }
      return respuestaJson({
        total: 1,
        limite: 100,
        desplazamiento: 0,
        transacciones: [crearTransaccion()],
      });
    });

    const { wrapper, router } = await montarConRuta("/?pagina=5");
    await flushPromises();

    expect(wrapper.get('[data-testid="resumen-paginacion"]').text()).toBe(
      "Mostrando 0 de 10 (página 5 de 1)",
    );

    await wrapper.get('input[data-testid="filtro-q"]').setValue("Temporal");
    await router.replace({ query: { estatus: "APROBADA" } });
    await flushPromises();
    await vi.advanceTimersByTimeAsync(350);
    await flushPromises();

    expect(llamadasTransacciones(fetchMock)).toEqual([
      "/api/transacciones?limite=100&desplazamiento=400",
      "/api/transacciones?estatus=APROBADA&limite=100&desplazamiento=0",
    ]);
  });
});
