import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import type { ListadoCuentas, ResumenCuenta } from "@/api/cuentas";
import { descargadorCsv } from "@/lib/csv";
import CuentasVista from "@/pages/CuentasVista.vue";
import { respuestaJson } from "./helpers/bitacora";

function crearCuentaEjemplo(sobreescritura: Partial<ResumenCuenta> = {}): ResumenCuenta {
  return {
    numero_cuenta: "6620318475",
    titular: "Ángel Antonio Apáez Acuña",
    tipo_cliente: "GENERAL",
    estatus: "ACTIVA",
    saldo: 36869.5,
    fecha_apertura: "2026-01-01",
    sistema: "RES",
    ultimo_movimiento: "2026-12-03T16:49:36-07:00",
    ...sobreescritura,
  };
}

function crearListadoEjemplo(cuentas: ResumenCuenta[] = []): ListadoCuentas {
  return {
    total: cuentas.length,
    limite: 100,
    desplazamiento: 0,
    cuentas,
  };
}

async function montarCuentas(urlInicial = "/cuentas") {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/cuentas", name: "cuentas", component: CuentasVista },
      { path: "/cuentas/:numero", name: "estado-cuenta", component: { template: "<div />" } },
    ],
  });
  await router.push(urlInicial);
  await router.isReady();
  const wrapper = mount(CuentasVista, { global: { plugins: [router] } });
  await flushPromises();
  return { wrapper, router };
}

describe("CuentasVista (IG 6.3)", () => {
  const descriptorClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    if (descriptorClipboard) {
      Object.defineProperty(navigator, "clipboard", descriptorClipboard);
    } else {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("carga /api/salud y /api/cuentas, muestra INACTIVA sin columna de sistema ni aviso de saldo bajo", async () => {
    const cuentas = [
      crearCuentaEjemplo({
        numero_cuenta: "3514126810",
        titular: "Mariana Salcido Ruiz",
        estatus: "INACTIVA",
        saldo: 5000,
        sistema: null,
        ultimo_movimiento: null,
      }),
      crearCuentaEjemplo({
        numero_cuenta: "4185092736",
        saldo: 100,
      }),
      crearCuentaEjemplo({
        numero_cuenta: "6620318475",
        saldo: 1000,
      }),
    ];

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      return respuestaJson(crearListadoEjemplo(cuentas));
    });

    const { wrapper } = await montarCuentas("/cuentas");

    expect(fetchMock).toHaveBeenCalledWith("/api/salud", expect.any(Object));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/cuentas?limite=100&desplazamiento=0",
      expect.any(Object),
    );
    expect(wrapper.text()).toContain("Solo lectura");
    expect(wrapper.get('[data-testid="estado-salud"]').attributes("role")).toBe("status");
    expect(wrapper.get('[data-testid="estado-salud"]').text()).toContain("En línea");
    expect(wrapper.text()).toContain("3 cuentas");
    const encabezados = wrapper.findAll("thead th").map((celda) => celda.text());
    expect(encabezados).toEqual(["Número", "Titular", "Tipo", "Estatus", "Saldo", "Último movimiento"]);
    expect(wrapper.text()).not.toContain("Común");
    expect(wrapper.text()).not.toContain("Saldo bajo");
    expect(wrapper.get('[data-testid="estatus-3514126810"]').text()).toBe("INACTIVA");
  });

  it("sincroniza filtros con la URL (q con debounce), copia número sin navegar y navega al pulsar la fila", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      return respuestaJson(crearListadoEjemplo([crearCuentaEjemplo()]));
    });

    const { wrapper, router } = await montarCuentas("/cuentas");

    vi.useFakeTimers();
    await wrapper.get('input[data-testid="filtro-q-cuentas"]').setValue("6620");
    vi.advanceTimersByTime(310);
    await flushPromises();
    vi.useRealTimers();

    await wrapper.get('select[data-testid="filtro-sistema-cuentas"]').setValue("RES");
    await wrapper.get('select[data-testid="filtro-tipo-cuentas"]').setValue("GENERAL");
    await wrapper.get('select[data-testid="filtro-estatus-cuentas"]').setValue("ACTIVA");
    await flushPromises();

    expect(router.currentRoute.value.query).toEqual({
      q: "6620",
      sistema: "RES",
      tipo_cliente: "GENERAL",
      estatus: "ACTIVA",
    });
    expect(String(fetchMock.mock.calls.at(-1)?.[0])).toContain(
      "/api/cuentas?q=6620&sistema=RES&tipo_cliente=GENERAL&estatus=ACTIVA",
    );

    // Copiar número no debe disparar navegación a /cuentas/:numero.
    await wrapper.get('button[data-testid="copiar-cuenta-6620318475"]').trigger("click");
    await flushPromises();
    expect(writeText).toHaveBeenCalledWith("6620318475");
    expect(router.currentRoute.value.path).toBe("/cuentas");

    // Clic en la fila abre /cuentas/:numero.
    await wrapper.get('tr[data-testid="fila-cuenta-6620318475"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/cuentas/6620318475");
  });

  it("exporta Copiar CSV y Descargar CSV y deshabilita botones cuando no hay cuentas", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    const guardarSpy = vi.spyOn(descargadorCsv, "guardar").mockImplementation(() => {});

    let vacio = true;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      return respuestaJson(
        vacio ? crearListadoEjemplo([]) : crearListadoEjemplo([crearCuentaEjemplo()]),
      );
    });

    const { wrapper } = await montarCuentas("/cuentas");
    expect(wrapper.get('button[data-testid="copiar-csv-cuentas"]').attributes("disabled")).toBeDefined();
    expect(wrapper.get('button[data-testid="descargar-csv-cuentas"]').attributes("disabled")).toBeDefined();
    expect(wrapper.text()).toContain("No se encontraron cuentas");

    vacio = false;
    await wrapper.get('button[data-testid="actualizar-cuentas"]').trigger("click");
    await flushPromises();

    await wrapper.get('button[data-testid="copiar-csv-cuentas"]').trigger("click");
    await flushPromises();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(wrapper.text()).toContain("CSV copiado al portapapeles");

    await wrapper.get('button[data-testid="descargar-csv-cuentas"]').trigger("click");
    expect(guardarSpy).toHaveBeenCalledTimes(1);
    expect(guardarSpy.mock.calls[0]?.[1]).toMatch(/^cuentas_\d{4}-\d{2}-\d{2}\.csv$/);
  });

  it("muestra alerta 503 y permite reintentar", async () => {
    let fallar = true;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      if (fallar) {
        return respuestaJson({ error: "SERVICIO_NO_DISPONIBLE", mensaje: "BD sin conexión." }, 503);
      }
      return respuestaJson(crearListadoEjemplo([crearCuentaEjemplo()]));
    });

    const { wrapper } = await montarCuentas("/cuentas");
    expect(wrapper.text()).toContain("BD sin conexión.");

    fallar = false;
    await wrapper.get('button[data-testid="reintentar-cuentas"]').trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("6620318475");
  });

  it("cancela el debounce de búsqueda al pulsar Actualizar para no duplicar peticiones", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      return respuestaJson(crearListadoEjemplo([crearCuentaEjemplo()]));
    });

    const { wrapper } = await montarCuentas("/cuentas");
    const llamadasIniciales = fetchMock.mock.calls.filter(([u]) =>
      String(u).startsWith("/api/cuentas"),
    ).length;

    vi.useFakeTimers();
    await wrapper.get('input[data-testid="filtro-q-cuentas"]').setValue("6620");
    await wrapper.get('button[data-testid="actualizar-cuentas"]').trigger("click");
    await flushPromises();
    vi.advanceTimersByTime(400);
    await flushPromises();
    vi.useRealTimers();

    const llamadasCuentas = fetchMock.mock.calls.filter(([u]) =>
      String(u).startsWith("/api/cuentas"),
    );
    expect(llamadasCuentas).toHaveLength(llamadasIniciales + 1);
    expect(String(llamadasCuentas.at(-1)?.[0])).toContain("q=6620");
  });
});
