import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import type { ResumenOperacion } from "@/api/resumen";
import PanelVista from "@/pages/PanelVista.vue";
import { respuestaJson } from "./helpers/bitacora";

function crearResumenEjemplo(sobreescritura: Partial<ResumenOperacion> = {}): ResumenOperacion {
  return {
    desde: null,
    hasta: null,
    totales: {
      total: 152,
      aprobadas: 69,
      rechazadas: 83,
      importe_aprobado: 184350,
      ultima_actividad: "2026-12-03T16:49:36-07:00",
    },
    por_sistema: [
      {
        sistema_solicitante: "RES",
        total: 102,
        aprobadas: 44,
        rechazadas: 58,
        importe_aprobado: 120400,
        codigo_rechazo_frecuente: "R03",
        ultima_actividad: "2026-12-03T16:49:36-07:00",
      },
      {
        sistema_solicitante: "VST",
        total: 0,
        aprobadas: 0,
        rechazadas: 0,
        importe_aprobado: 0,
        codigo_rechazo_frecuente: null,
        ultima_actividad: null,
      },
      {
        sistema_solicitante: "VGS",
        total: 20,
        aprobadas: 11,
        rechazadas: 9,
        importe_aprobado: 18650,
        codigo_rechazo_frecuente: "R06",
        ultima_actividad: "2026-12-01T18:17:00-07:00",
      },
      {
        sistema_solicitante: "SRE",
        total: 7,
        aprobadas: 4,
        rechazadas: 3,
        importe_aprobado: 9320,
        codigo_rechazo_frecuente: "R03",
        ultima_actividad: "2026-12-01T16:31:00-07:00",
      },
      {
        sistema_solicitante: "SPA",
        total: 3,
        aprobadas: 1,
        rechazadas: 2,
        importe_aprobado: 1800,
        codigo_rechazo_frecuente: "R04",
        ultima_actividad: "2026-11-26T17:21:00-07:00",
      },
      {
        sistema_solicitante: "GEE",
        total: 9,
        aprobadas: 4,
        rechazadas: 5,
        importe_aprobado: 24500,
        codigo_rechazo_frecuente: "R01",
        ultima_actividad: "2026-12-01T16:39:00-07:00",
      },
      {
        sistema_solicitante: "GJA",
        total: 2,
        aprobadas: 1,
        rechazadas: 1,
        importe_aprobado: 1000,
        codigo_rechazo_frecuente: "R02",
        ultima_actividad: "2026-11-26T17:14:00-07:00",
      },
      {
        sistema_solicitante: "CIO",
        total: 5,
        aprobadas: 2,
        rechazadas: 3,
        importe_aprobado: 4480,
        codigo_rechazo_frecuente: "R06",
        ultima_actividad: "2026-12-03T16:26:00-07:00",
      },
      {
        sistema_solicitante: null,
        total: 4,
        aprobadas: 2,
        rechazadas: 2,
        importe_aprobado: 4200,
        codigo_rechazo_frecuente: "R06",
        ultima_actividad: "2026-12-02T01:00:00-07:00",
      },
    ],
    por_codigo: [
      { codigo_rechazo: "R01", motivo: "Cuenta origen inexistente o inactiva", total: 11 },
      { codigo_rechazo: "R02", motivo: "Cuenta destino inexistente o inactiva", total: 10 },
      { codigo_rechazo: "R03", motivo: "Fondos insuficientes", total: 23 },
      { codigo_rechazo: "R04", motivo: "El titular no coincide", total: 13 },
      { codigo_rechazo: "R05", motivo: "Error técnico al aplicar movimientos", total: 10 },
      { codigo_rechazo: "R06", motivo: "Solicitud incompleta o importe inválido", total: 16 },
    ],
    por_tipo: [
      { tipo_operacion: "TRANSFERENCIA", total: 118, aprobadas: 51 },
      { tipo_operacion: "DEPOSITO", total: 21, aprobadas: 12 },
      { tipo_operacion: "RETIRO", total: 13, aprobadas: 6 },
    ],
    por_dia: [
      { fecha: "2026-12-01", aprobadas: 22, rechazadas: 24 },
      { fecha: "2026-12-03", aprobadas: 12, rechazadas: 16 },
    ],
    ...sobreescritura,
  };
}

async function montarPanel(urlInicial = "/panel") {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/panel", name: "panel", component: PanelVista },
      { path: "/", name: "transacciones", component: { template: "<div />" } },
    ],
  });
  await router.push(urlInicial);
  await router.isReady();
  const wrapper = mount(PanelVista, { global: { plugins: [router] } });
  await flushPromises();
  return { wrapper, router };
}

describe("PanelVista (IG 6.2)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("carga /api/salud y /api/resumen en modo Todo por defecto y renderiza KPIs, SVG, sistemas y pistas R01-R06", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      return respuestaJson(crearResumenEjemplo());
    });

    const { wrapper } = await montarPanel("/panel");

    expect(fetchMock).toHaveBeenCalledWith("/api/salud", expect.any(Object));
    expect(fetchMock).toHaveBeenCalledWith("/api/resumen", expect.any(Object));

    expect(wrapper.text()).toContain("Solo lectura");
    expect(wrapper.get('[data-testid="estado-salud"]').attributes("role")).toBe("status");
    expect(wrapper.get('[data-testid="estado-salud"]').text()).toContain("En línea");
    expect(wrapper.text()).toContain("En línea");
    expect(wrapper.text()).toContain("152");
    expect(wrapper.text()).toContain("69");
    expect(wrapper.text()).toContain("83");
    expect(wrapper.text()).toContain("$184,350.00");
    expect(wrapper.text()).toContain("Sin actividad");
    expect(wrapper.text()).toContain("Sin sistema");
    expect(wrapper.text()).toContain("Gestión de Reservas");
    expect(wrapper.text()).toContain("Fondos insuficientes");
    expect(wrapper.text()).toContain("Transferencia");

    // Gráfica SVG con barras y tabla accesible equivalente (incluye el día intermedio 2026-12-02 rellenado).
    expect(wrapper.find('svg[data-testid="grafica-actividad-diaria"]').exists()).toBe(true);
    const tablaAccesible = wrapper.get('[data-testid="tabla-actividad-accesible"]');
    expect(tablaAccesible.text()).toContain("2026-12-01");
    expect(tablaAccesible.text()).toContain("2026-12-02");
    expect(tablaAccesible.text()).toContain("2026-12-03");
  });

  it("sincroniza chips de periodo y fechas con la URL y navega a la bitácora filtrada al pulsar sistema o código", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      return respuestaJson(crearResumenEjemplo());
    });

    const { wrapper, router } = await montarPanel("/panel");

    expect(wrapper.get('button[data-testid="chip-periodo-todo"]').attributes("aria-pressed")).toBe("true");
    expect(wrapper.get('button[data-testid="chip-periodo-7"]').attributes("aria-pressed")).toBe("false");

    await wrapper.get('button[data-testid="chip-periodo-7"]').trigger("click");
    await flushPromises();

    expect(wrapper.get('button[data-testid="chip-periodo-7"]').attributes("aria-pressed")).toBe("true");
    expect(wrapper.get('button[data-testid="chip-periodo-todo"]').attributes("aria-pressed")).toBe("false");

    expect(router.currentRoute.value.query.desde).toBeTruthy();
    expect(router.currentRoute.value.query.hasta).toBeTruthy();
    const ultimaLlamada = String(fetchMock.mock.calls.at(-1)?.[0]);
    expect(ultimaLlamada).toContain("/api/resumen?desde=");

    const desdeActivo = String(router.currentRoute.value.query.desde);
    const hastaActivo = String(router.currentRoute.value.query.hasta);
    expect(wrapper.get('input[data-testid="input-panel-desde"]').attributes("max")).toBe(hastaActivo);
    expect(wrapper.get('input[data-testid="input-panel-hasta"]').attributes("min")).toBe(desdeActivo);

    // Si alguien ingresa manualmente hasta < desde, limpia desde para mantener coherencia.
    await wrapper.get('input[data-testid="input-panel-hasta"]').setValue("2025-01-01");
    await wrapper.get('input[data-testid="input-panel-hasta"]').trigger("change");
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({ hasta: "2025-01-01" });

    await wrapper.get('button[data-testid="chip-periodo-7"]').trigger("click");
    await flushPromises();

    await wrapper.get('[data-testid="fila-sistema-RES"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/");
    expect(router.currentRoute.value.query).toEqual({
      sistema_solicitante: "RES",
      desde: desdeActivo,
      hasta: hastaActivo,
    });

    await router.push(`/panel?desde=${desdeActivo}&hasta=${hastaActivo}`);
    await flushPromises();
    await wrapper.get('[data-testid="fila-codigo-R03"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/");
    expect(router.currentRoute.value.query).toEqual({
      codigo_rechazo: "R03",
      desde: desdeActivo,
      hasta: hastaActivo,
    });
  });

  it("maneja estado vacío sin errores y muestra error con Reintentar ante 503", async () => {
    let fallar = true;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      if (fallar) {
        return respuestaJson({ error: "SERVICIO_NO_DISPONIBLE", mensaje: "BD caída." }, 503);
      }
      return respuestaJson(
        crearResumenEjemplo({
          totales: {
            total: 0,
            aprobadas: 0,
            rechazadas: 0,
            importe_aprobado: 0,
            ultima_actividad: null,
          },
          por_dia: [],
        }),
      );
    });

    const { wrapper } = await montarPanel("/panel");
    expect(wrapper.text()).toContain("BD caída.");

    fallar = false;
    await wrapper.get('button[data-testid="boton-reintentar-panel"]').trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("Sin actividad diaria registrada");
  });

  it("muestra la fila BCO (Banco · ajustes) sin contarla en los 8 sistemas y navega a la bitácora", async () => {
    const base = crearResumenEjemplo();
    const resumenConBanco = crearResumenEjemplo({
      por_sistema: [
        ...base.por_sistema,
        {
          sistema_solicitante: "BCO",
          total: 2,
          aprobadas: 2,
          rechazadas: 0,
          importe_aprobado: 1000,
          codigo_rechazo_frecuente: null,
          ultima_actividad: "2026-12-06T12:00:00-07:00",
        },
      ],
    });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      return respuestaJson(resumenConBanco);
    });

    const { wrapper, router } = await montarPanel("/panel");

    expect(wrapper.text()).toContain("7 de 8 sistemas con actividad");
    const filaBanco = wrapper.get('[data-testid="fila-sistema-BCO"]');
    expect(filaBanco.text()).toContain("BCO");
    expect(filaBanco.text()).toContain("Banco · ajustes");

    await filaBanco.trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/");
    expect(router.currentRoute.value.query).toEqual({ sistema_solicitante: "BCO" });
  });
});
