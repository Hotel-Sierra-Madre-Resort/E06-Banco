import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import type { ListadoTransacciones, ResumenTransaccion } from "@/api/transacciones";
import { descargadorCsv } from "@/lib/csv";
import { descargadorPdf, exportarBitacoraPdf } from "@/lib/pdf";
import BitacoraVista from "@/pages/BitacoraVista.vue";

vi.mock("@/lib/pdf", async (importarOriginal) => {
  const original = await importarOriginal<typeof import("@/lib/pdf")>();
  return { ...original, exportarBitacoraPdf: vi.fn(original.exportarBitacoraPdf) };
});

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

let wrapperActivo: { unmount: () => void } | null = null;

async function montarConRuta(rutaInicial = "/") {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: "/", name: "transacciones", component: BitacoraVista }],
  });
  await router.push(rutaInicial);
  await router.isReady();
  const wrapper = mount(BitacoraVista, { global: { plugins: [router] } });
  wrapperActivo = wrapper;
  return { wrapper, router };
}

function listadoDeUno(transaccion: ResumenTransaccion = crearTransaccion()): ListadoTransacciones {
  return { total: 1, limite: 100, desplazamiento: 0, transacciones: [transaccion] };
}

function simularApi(listado: ListadoTransacciones = listadoDeUno()) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const ruta = String(url);
    if (ruta === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
    if (ruta.startsWith("/api/transacciones/")) {
      return respuestaJson({ error: "TRANSACCION_NO_ENCONTRADA", mensaje: "No existe." }, 404);
    }
    return respuestaJson(listado);
  });
}

function llamadasSalud(fetchMock: { mock: { calls: unknown[][] } }): number {
  return fetchMock.mock.calls.filter((call) => String(call[0]) === "/api/salud").length;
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
    wrapperActivo?.unmount();
    wrapperActivo = null;
    vi.mocked(exportarBitacoraPdf).mockClear();
    expect(document.body.style.overflow).toBe("");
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

  it("salta a la última página válida cuando la solicitada excede el total y cancela debounce al navegar", async () => {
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

    expect(router.currentRoute.value.query.pagina).toBeUndefined();
    expect(wrapper.get('[data-testid="resumen-paginacion"]').text()).toBe(
      "Mostrando 1–1 de 1 (página 1 de 1)",
    );
    expect(wrapper.text()).not.toContain("Aún no hay transacciones registradas");

    await wrapper.get('input[data-testid="filtro-q"]').setValue("Temporal");
    await router.replace({ query: { estatus: "APROBADA" } });
    await flushPromises();
    await vi.advanceTimersByTimeAsync(350);
    await flushPromises();

    expect(llamadasTransacciones(fetchMock)).toEqual([
      "/api/transacciones?limite=100&desplazamiento=400",
      "/api/transacciones?limite=100&desplazamiento=0",
      "/api/transacciones?estatus=APROBADA&limite=100&desplazamiento=0",
    ]);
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

    wrapper.unmount();
    wrapperActivo = null;
    await vi.advanceTimersByTimeAsync(60_000);

    expect(senalPendiente?.aborted).toBe(true);
    expect(llamadasTransacciones(fetchMock)).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("agrupa en una sola petición lo que se escribe dentro del debounce", async () => {
    const fetchMock = simularApi();

    const { wrapper } = await montarConRuta();
    await flushPromises();
    const input = wrapper.get('input[data-testid="filtro-q"]');
    await input.setValue("a");
    vi.advanceTimersByTime(200);
    await input.setValue("ab");
    vi.advanceTimersByTime(200);
    await input.setValue("abc");
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();

    expect(llamadasTransacciones(fetchMock)).toEqual([
      "/api/transacciones?limite=100&desplazamiento=0",
      "/api/transacciones?q=abc&limite=100&desplazamiento=0",
    ]);
  });

  it("al invertir el rango de fechas limpia el extremo opuesto", async () => {
    const fetchMock = simularApi();

    const { wrapper, router } = await montarConRuta("/?desde=2026-11-10&hasta=2026-11-20");
    await flushPromises();

    await wrapper.get('input[data-testid="filtro-hasta"]').setValue("2026-11-05");
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({ hasta: "2026-11-05" });

    await wrapper.get('input[data-testid="filtro-desde"]').setValue("2026-11-08");
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({ desde: "2026-11-08" });
    expect(llamadasTransacciones(fetchMock).at(-1)).toBe(
      "/api/transacciones?desde=2026-11-08&limite=100&desplazamiento=0",
    );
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

  it("el PDF resume los filtros de la última carga, no lo que se escribe sin aplicar", async () => {
    vi.spyOn(descargadorPdf, "guardar").mockImplementation(() => {});
    simularApi({ ...listadoDeUno(), total: 120, limite: 25 });

    const { wrapper } = await montarConRuta("/?limite=25");
    await flushPromises();
    const busqueda = wrapper.get('input[data-testid="filtro-q"]');
    await busqueda.setValue("hotel");
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();
    await busqueda.setValue("sin aplicar");
    await wrapper.get('button[data-testid="boton-exportar-pdf"]').trigger("click");
    await flushPromises();

    expect(exportarBitacoraPdf).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ q: "hotel" }),
      expect.any(Date),
      { total: 120, paginaActual: 1, totalPaginas: 5 },
    );
  });

  it("avisa cuando falla copiar, descargar o exportar", async () => {
    simularApi();
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockRejectedValue(new Error("denegado")) },
      configurable: true,
    });
    vi.spyOn(descargadorCsv, "guardar").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    vi.spyOn(descargadorPdf, "guardar").mockImplementation(() => {
      throw new Error("bloqueado");
    });

    const { wrapper } = await montarConRuta();
    await flushPromises();
    const mensajeError = () => wrapper.get('[data-testid="error-exportacion"]').text();
    const anuncio = () => wrapper.get('[data-testid="aviso-exportacion"]').text();

    await wrapper.get('button[data-testid="boton-copiar-csv"]').trigger("click");
    await flushPromises();
    expect(mensajeError()).toBe("No se pudo copiar al portapapeles.");
    expect(anuncio()).toBe("No se pudo copiar al portapapeles.");

    await wrapper.get('button[data-testid="boton-descargar-csv"]').trigger("click");
    await flushPromises();
    expect(mensajeError()).toBe("No se pudo descargar el archivo CSV.");

    const textos: string[] = [];
    const observador = new MutationObserver(() => textos.push(anuncio()));
    observador.observe(wrapper.get('[data-testid="aviso-exportacion"]').element, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    await wrapper.get('button[data-testid="boton-descargar-csv"]').trigger("click");
    await flushPromises();
    observador.disconnect();
    expect(textos).toContain("");
    expect(anuncio()).toBe("No se pudo descargar el archivo CSV.");

    await wrapper.get('button[data-testid="boton-exportar-pdf"]').trigger("click");
    await flushPromises();
    expect(mensajeError()).toBe("No se pudo generar el PDF del listado.");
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

  it("abrir o cambiar solo el folio no vuelve a pedir el listado", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const texto = String(url);
      if (texto === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      if (texto.startsWith("/api/transacciones/")) {
        return respuestaJson({ error: "TRANSACCION_NO_ENCONTRADA", mensaje: "No existe." }, 404);
      }
      return respuestaJson(listadoDeUno());
    });

    const { router } = await montarConRuta();
    await flushPromises();
    await router.replace({ query: { folio: "OP-2026-000101" } });
    await flushPromises();
    await router.replace({ query: { folio: "OP-2026-000102" } });
    await flushPromises();
    await router.replace({ query: {} });
    await flushPromises();

    expect(llamadasTransacciones(fetchMock).filter((u) => u.includes("?"))).toHaveLength(1);
  });

  it("Anterior regresa una página y quita el parámetro al llegar a la primera", async () => {
    const fetchMock = simularApi({ ...listadoDeUno(), total: 120, limite: 25 });

    const { wrapper, router } = await montarConRuta("/?limite=25&pagina=3");
    await flushPromises();

    await wrapper.get('button[data-testid="paginacion-anterior"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.query.pagina).toBe("2");

    await wrapper.get('button[data-testid="paginacion-anterior"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.query.pagina).toBeUndefined();
    expect(llamadasTransacciones(fetchMock).at(-1)).toBe(
      "/api/transacciones?limite=25&desplazamiento=0",
    );
  });

  it("marca solo la fila copiada, lo anuncia y retira el aviso a los 1.5 s", async () => {
    simularApi({
      total: 2,
      limite: 100,
      desplazamiento: 0,
      transacciones: [crearTransaccion(), crearTransaccion({ folio_operacion: "OP-2026-000102" })],
    });
    const writeText = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("x"));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });

    const { wrapper } = await montarConRuta();
    await flushPromises();
    const aviso = () => wrapper.get('[data-testid="aviso-copia-folio"]').text();
    const icono = (folio: string) =>
      wrapper.get(`button[data-testid="copiar-folio-${folio}"] svg`).classes();

    await wrapper.get('button[data-testid="copiar-folio-OP-2026-000101"]').trigger("click");
    await flushPromises();
    expect(aviso()).toBe("Folio OP-2026-000101 copiado");
    expect(icono("OP-2026-000101")).toContain("text-success");
    expect(icono("OP-2026-000102")).not.toContain("text-success");

    vi.advanceTimersByTime(1500);
    await flushPromises();
    expect(aviso()).toBe("");

    await wrapper.get('button[data-testid="copiar-folio-OP-2026-000102"]').trigger("click");
    await flushPromises();
    expect(aviso()).toBe("No se pudo copiar el folio OP-2026-000102");
    expect(icono("OP-2026-000102")).toContain("text-destructive");
  });

  it("anuncia la copia del CSV y limpia el error anterior al tener éxito", async () => {
    simularApi();
    const writeText = vi
      .fn()
      .mockRejectedValueOnce(new Error("denegado"))
      .mockResolvedValueOnce(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });

    const { wrapper } = await montarConRuta();
    await flushPromises();
    const boton = wrapper.get('button[data-testid="boton-copiar-csv"]');

    await boton.trigger("click");
    await flushPromises();
    expect(wrapper.find('[data-testid="error-exportacion"]').exists()).toBe(true);

    await boton.trigger("click");
    await flushPromises();
    expect(wrapper.find('[data-testid="error-exportacion"]').exists()).toBe(false);
    expect(wrapper.get('[data-testid="aviso-exportacion"]').text()).toBe(
      "CSV copiado al portapapeles",
    );
  });

  it("una búsqueda pendiente no deshace Siguiente ni duplica la petición", async () => {
    const fetchMock = simularApi({ ...listadoDeUno(), total: 300 });

    const { wrapper, router } = await montarConRuta();
    await flushPromises();
    await wrapper.get('input[data-testid="filtro-q"]').setValue("abc");
    await wrapper.get('button[data-testid="paginacion-siguiente"]').trigger("click");
    await flushPromises();
    await vi.advanceTimersByTimeAsync(350);
    await flushPromises();

    expect(router.currentRoute.value.query.pagina).toBe("2");
    expect(llamadasTransacciones(fetchMock)).toEqual([
      "/api/transacciones?limite=100&desplazamiento=0",
      "/api/transacciones?q=abc&limite=100&desplazamiento=100",
    ]);
  });

  it("una búsqueda pendiente no duplica la petición al pulsar Anterior", async () => {
    const fetchMock = simularApi({ ...listadoDeUno(), total: 300 });

    const { wrapper } = await montarConRuta("/?pagina=2");
    await flushPromises();
    await wrapper.get('input[data-testid="filtro-q"]').setValue("abc");
    await wrapper.get('button[data-testid="paginacion-anterior"]').trigger("click");
    await flushPromises();
    await vi.advanceTimersByTimeAsync(350);
    await flushPromises();

    expect(llamadasTransacciones(fetchMock)).toEqual([
      "/api/transacciones?limite=100&desplazamiento=100",
      "/api/transacciones?q=abc&limite=100&desplazamiento=0",
    ]);
  });

  it("una búsqueda pendiente no duplica la petición al cambiar el tamaño de página", async () => {
    const fetchMock = simularApi({ ...listadoDeUno(), total: 300 });

    const { wrapper } = await montarConRuta();
    await flushPromises();
    await wrapper.get('input[data-testid="filtro-q"]').setValue("abc");
    await wrapper.get('select[data-testid="selector-limite"]').setValue("25");
    await flushPromises();
    await vi.advanceTimersByTimeAsync(350);
    await flushPromises();

    expect(llamadasTransacciones(fetchMock)).toEqual([
      "/api/transacciones?limite=100&desplazamiento=0",
      "/api/transacciones?q=abc&limite=25&desplazamiento=0",
    ]);
  });

  it("Siguiente queda deshabilitado al llegar al desplazamiento máximo", async () => {
    simularApi({ ...listadoDeUno(), total: 2_000_000 });

    const { wrapper } = await montarConRuta("/?pagina=10001");
    await flushPromises();

    expect(
      wrapper.get('button[data-testid="paginacion-siguiente"]').attributes("disabled"),
    ).toBeDefined();
  });

  it("en la última página exacta Siguiente queda deshabilitado", async () => {
    simularApi({ ...listadoDeUno(), total: 50 });

    const { wrapper } = await montarConRuta("/?limite=25&pagina=2");
    await flushPromises();

    expect(
      wrapper.get('button[data-testid="paginacion-siguiente"]').attributes("disabled"),
    ).toBeDefined();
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

  it("el PDF usa los filtros pedidos, no lo escrito con la carga en vuelo", async () => {
    vi.spyOn(descargadorPdf, "guardar").mockImplementation(() => {});
    const resolvedores: ((respuesta: Response) => void)[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      if (String(url) === "/api/salud") {
        return Promise.resolve(respuestaJson({ estatus: "ok", base_de_datos: "ok" }));
      }
      return new Promise((resolve) => resolvedores.push(resolve));
    });

    const { wrapper } = await montarConRuta("/?q=hotel");
    await flushPromises();
    await wrapper.get('input[data-testid="filtro-q"]').setValue("sin aplicar");
    resolvedores[0]?.(respuestaJson(listadoDeUno()));
    await flushPromises();
    await wrapper.get('button[data-testid="boton-exportar-pdf"]').trigger("click");
    await flushPromises();

    expect(exportarBitacoraPdf).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ q: "hotel" }),
      expect.any(Date),
      expect.any(Object),
    );
  });

  it("cambiar filtro, búsqueda o tamaño desde la página 3 vuelve a la primera", async () => {
    const fetchMock = simularApi({ ...listadoDeUno(), total: 300, limite: 25 });

    const { wrapper, router } = await montarConRuta("/?limite=25&pagina=3");
    await flushPromises();
    await wrapper.get('select[data-testid="filtro-estatus"]').setValue("APROBADA");
    await flushPromises();
    expect(router.currentRoute.value.query.pagina).toBeUndefined();

    await router.replace({ query: { limite: "25", pagina: "3" } });
    await flushPromises();
    await wrapper.get('input[data-testid="filtro-q"]').setValue("hotel");
    await vi.advanceTimersByTimeAsync(300);
    await flushPromises();
    expect(router.currentRoute.value.query.pagina).toBeUndefined();

    await router.replace({ query: { limite: "25", pagina: "3" } });
    await flushPromises();
    await wrapper.get('select[data-testid="selector-limite"]').setValue("50");
    await flushPromises();
    expect(router.currentRoute.value.query.pagina).toBeUndefined();
    expect(llamadasTransacciones(fetchMock).at(-1)).toBe(
      "/api/transacciones?limite=50&desplazamiento=0",
    );
  });

  it("una navegación externa a / aplica el tamaño y la página predeterminados", async () => {
    const fetchMock = simularApi({ ...listadoDeUno(), total: 300 });

    const { router } = await montarConRuta("/?limite=25&pagina=3");
    await flushPromises();
    await router.push("/");
    await flushPromises();

    expect(llamadasTransacciones(fetchMock).at(-1)).toBe(
      "/api/transacciones?limite=100&desplazamiento=0",
    );
  });

  it("con solo fechas y sin resultados ofrece limpiar los filtros", async () => {
    simularApi({ total: 0, limite: 100, desplazamiento: 0, transacciones: [] });

    const { wrapper } = await montarConRuta("/?desde=2026-11-01");
    await flushPromises();

    expect(wrapper.text()).toContain("No hay transacciones que coincidan");
    expect(wrapper.find('button[data-testid="boton-limpiar-filtros"]').exists()).toBe(true);
  });

  it("Enter en la fila abre el detalle, pero no sobre el botón de copiar folio", async () => {
    simularApi();
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });

    const { wrapper, router } = await montarConRuta();
    await flushPromises();
    await wrapper
      .get('button[data-testid="copiar-folio-OP-2026-000101"]')
      .trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(router.currentRoute.value.query.folio).toBeUndefined();

    await wrapper.get("tbody tr").trigger("keydown", { key: "Enter" });
    await flushPromises();
    expect(router.currentRoute.value.query.folio).toBe("OP-2026-000101");
  });
});
