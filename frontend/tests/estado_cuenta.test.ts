import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import type { DetalleCuenta, EstadoCuenta } from "@/api/cuentas";
import type { DetalleTransaccion } from "@/api/transacciones";
import { descargadorCsv } from "@/lib/csv";
import { descargadorPdf } from "@/lib/pdf";
import EstadoCuentaVista from "@/pages/EstadoCuentaVista.vue";
import { respuestaJson } from "./helpers/bitacora";

function crearDetalleEjemplo(sobreescritura: Partial<DetalleCuenta> = {}): DetalleCuenta {
  return {
    numero_cuenta: "6620318475",
    titular: "Ángel Antonio Apáez Acuña",
    tipo_cliente: "GENERAL",
    estatus: "ACTIVA",
    saldo: 36869.5,
    fecha_apertura: "2026-01-01",
    sistema: "RES",
    ultimo_movimiento: "2026-12-03T16:49:36-07:00",
    transacciones_rechazadas: 21,
    ...sobreescritura,
  };
}

function crearEstadoEjemplo(sobreescritura: Partial<EstadoCuenta> = {}): EstadoCuenta {
  return {
    numero_cuenta: "6620318475",
    periodo: {
      desde: "2026-11-07",
      hasta: "2026-12-06",
      saldo_inicial: 50000,
      abonos: 1250,
      cargos: 14380.5,
      saldo_final: 36869.5,
    },
    total: 2,
    limite: 25,
    desplazamiento: 0,
    movimientos: [
      {
        folio_operacion: "OP-2026-000148",
        fecha_hora: "2026-12-03T16:49:36-07:00",
        tipo_movimiento: "RETIRO",
        tipo_operacion: "TRANSFERENCIA",
        importe: 1850,
        saldo_resultante: 36869.5,
        contraparte: "2047391856",
        sistema_solicitante: "RES",
        concepto: "Anticipo de reservación",
      },
      {
        folio_operacion: "OP-2026-000059",
        fecha_hora: "2026-11-26T14:27:00-07:00",
        tipo_movimiento: "DEPOSITO",
        tipo_operacion: "DEPOSITO",
        importe: 1250,
        saldo_resultante: 38719.5,
        contraparte: null,
        sistema_solicitante: "RES",
        concepto: "Depósito en ventanilla",
      },
    ],
    ...sobreescritura,
  };
}

function crearDetalleTx(): DetalleTransaccion {
  return {
    folio_operacion: "OP-2026-000148",
    folio_solicitud: "RES-2026-000148",
    fecha_hora: "2026-12-03T16:49:36-07:00",
    tipo_operacion: "TRANSFERENCIA",
    cuenta_origen: "6620318475",
    cuenta_destino: "2047391856",
    importe: 1850,
    estatus: "APROBADA",
    codigo_rechazo: null,
    sistema_solicitante: "RES",
    concepto: "Anticipo de reservación",
    titular_origen: "Ángel Antonio Apáez Acuña",
    motivo_rechazo: null,
    fecha_hora_solicitud: "2026-12-03T16:49:35-07:00",
    movimientos: [],
  };
}

async function montarEstado(urlInicial = "/cuentas/6620318475") {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/cuentas", name: "cuentas", component: { template: "<div />" } },
      { path: "/cuentas/:numero", name: "estado-cuenta", component: EstadoCuentaVista },
      { path: "/", name: "transacciones", component: { template: "<div />" } },
    ],
  });
  await router.push(urlInicial);
  await router.isReady();
  const wrapper = mount(EstadoCuentaVista, { global: { plugins: [router] } });
  await flushPromises();
  return { wrapper, router };
}

describe("EstadoCuentaVista (IG 6.4)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.body.style.overflow = "";
  });

  it("carga ficha, 30 días por defecto, KPIs del periodo, SVG y enlace a rechazos", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const ruta = String(url);
      if (ruta === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      if (ruta === "/api/cuentas/6620318475") return respuestaJson(crearDetalleEjemplo());
      if (ruta.startsWith("/api/cuentas/6620318475/movimientos")) {
        return respuestaJson(crearEstadoEjemplo());
      }
      return respuestaJson({}, 404);
    });

    const { wrapper } = await montarEstado("/cuentas/6620318475");

    expect(fetchMock).toHaveBeenCalledWith("/api/salud", expect.any(Object));
    expect(fetchMock).toHaveBeenCalledWith("/api/cuentas/6620318475", expect.any(Object));
    const llamadaMovs = fetchMock.mock.calls
      .map((c) => String(c[0]))
      .find((r) => r.startsWith("/api/cuentas/6620318475/movimientos"));
    expect(llamadaMovs).toContain("desde=");
    expect(llamadaMovs).toContain("hasta=");
    expect(llamadaMovs).toContain("limite=25");

    expect(wrapper.text()).toContain("Solo lectura");
    expect(wrapper.text()).toContain("6620318475");
    expect(wrapper.text()).toContain("Ángel Antonio Apáez Acuña");
    expect(wrapper.text()).toContain("$50,000.00");
    expect(wrapper.get('[data-testid="cargo-OP-2026-000148"]').text()).toBe("-$1,850.00");
    expect(wrapper.get('[data-testid="cargo-OP-2026-000059"]').text()).toBe("");
    expect(wrapper.text()).toContain("$1,250.00");
    expect(wrapper.text()).toContain("$14,380.50");
    expect(wrapper.text()).toContain("$36,869.50");
    expect(wrapper.text()).toContain("Ver 21 rechazos en la bitácora");

    expect(wrapper.find('svg[data-testid="grafica-evolucion-saldo"]').exists()).toBe(true);
    expect(wrapper.get('[data-testid="tabla-saldo-accesible"]').text()).toContain("OP-2026-000148");
  });

  it("sincroniza Todo (?todo=1), abre ModalComprobante (?folio=) y navega por contraparte", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const ruta = String(url);
      if (ruta === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      if (ruta === "/api/cuentas/6620318475") return respuestaJson(crearDetalleEjemplo());
      if (ruta === "/api/cuentas/2047391856") {
        return respuestaJson(
          crearDetalleEjemplo({
            numero_cuenta: "2047391856",
            titular: "Gestión de Reservas (RES)",
            tipo_cliente: "COMERCIAL",
            transacciones_rechazadas: 0,
          }),
        );
      }
      if (ruta.startsWith("/api/cuentas/2047391856/movimientos")) {
        return respuestaJson(
          crearEstadoEjemplo({
            numero_cuenta: "2047391856",
            total: 0,
            movimientos: [],
          }),
        );
      }
      if (ruta.startsWith("/api/cuentas/6620318475/movimientos")) {
        return respuestaJson(crearEstadoEjemplo());
      }
      if (ruta === "/api/transacciones/OP-2026-000148") {
        return respuestaJson(crearDetalleTx());
      }
      return respuestaJson({}, 404);
    });

    const { wrapper, router } = await montarEstado("/cuentas/6620318475");

    expect(wrapper.get('button[data-testid="chip-estado-30"]').attributes("aria-pressed")).toBe("true");
    expect(wrapper.get('button[data-testid="chip-estado-todo"]').attributes("aria-pressed")).toBe("false");

    await wrapper.get('button[data-testid="chip-estado-todo"]').trigger("click");
    await flushPromises();
    expect(wrapper.get('button[data-testid="chip-estado-todo"]').attributes("aria-pressed")).toBe("true");
    expect(router.currentRoute.value.query).toEqual({ todo: "1" });
    expect(String(fetchMock.mock.calls.at(-1)?.[0])).toBe(
      "/api/cuentas/6620318475/movimientos?limite=25&desplazamiento=0",
    );

    // Clic en folio abre ModalComprobante con ?folio=.
    await wrapper.get('button[data-testid="folio-mov-OP-2026-000148"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.query.folio).toBe("OP-2026-000148");
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true);

    // Clic en contraparte navega al estado de cuenta de esa cuenta.
    await wrapper.get('a[data-testid="contraparte-2047391856"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/cuentas/2047391856");
    expect(wrapper.text()).toContain("Gestión de Reservas (RES)");
    expect(wrapper.text()).not.toContain("Ver 0 rechazos");
  });

  it("exporta CSV y PDF del estado de cuenta y maneja 404 y 503", async () => {
    const guardarCsv = vi.spyOn(descargadorCsv, "guardar").mockImplementation(() => {});
    const guardarPdf = vi.spyOn(descargadorPdf, "guardar").mockImplementation(() => {});

    let modo: "ok" | "404" | "503" = "404";
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const ruta = String(url);
      if (ruta === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      if (modo === "404") {
        return respuestaJson({ error: "CUENTA_NO_ENCONTRADA", mensaje: "No existe." }, 404);
      }
      if (modo === "503") {
        return respuestaJson({ error: "SERVICIO_NO_DISPONIBLE", mensaje: "BD sin conexión." }, 503);
      }
      if (ruta === "/api/cuentas/6620318475") return respuestaJson(crearDetalleEjemplo());
      return respuestaJson(crearEstadoEjemplo());
    });

    const vista404 = await montarEstado("/cuentas/9999999999");
    expect(vista404.wrapper.text()).toContain("Cuenta no encontrada");
    expect(vista404.wrapper.find('a[href="/cuentas"]').exists()).toBe(true);

    modo = "503";
    const vista503 = await montarEstado("/cuentas/6620318475");
    expect(vista503.wrapper.text()).toContain("BD sin conexión.");

    modo = "ok";
    await vista503.wrapper.get('button[data-testid="reintentar-estado"]').trigger("click");
    await flushPromises();

    await vista503.wrapper.get('button[data-testid="descargar-csv-estado"]').trigger("click");
    expect(guardarCsv).toHaveBeenCalledTimes(1);
    expect(guardarCsv.mock.calls[0]?.[1]).toMatch(/^estado_cuenta_6620318475_\d{4}-\d{2}-\d{2}\.csv$/);

    await vista503.wrapper.get('button[data-testid="exportar-pdf-estado"]').trigger("click");
    await flushPromises();
    expect(guardarPdf).toHaveBeenCalledTimes(1);
    expect(guardarPdf.mock.calls[0]?.[1]).toMatch(/^estado_cuenta_6620318475_\d{4}-\d{2}-\d{2}\.pdf$/);
  });

  it("limpia los datos previos al navegar a otra cuenta y no dispara doble carga ni deja datos si da 503", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const ruta = String(url);
      if (ruta === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      if (ruta === "/api/cuentas/6620318475") return respuestaJson(crearDetalleEjemplo());
      if (ruta.startsWith("/api/cuentas/6620318475/movimientos")) {
        return respuestaJson(crearEstadoEjemplo());
      }
      return respuestaJson({ error: "SERVICIO_NO_DISPONIBLE", mensaje: "BD sin conexión." }, 503);
    });

    const { wrapper } = await montarEstado("/cuentas/6620318475");
    expect(wrapper.text()).toContain("Ángel Antonio Apáez Acuña");

    await wrapper.get('a[data-testid="contraparte-2047391856"]').trigger("click");
    await flushPromises();

    const llamadasSegunda = fetchMock.mock.calls.filter(
      ([u]) => String(u) === "/api/cuentas/2047391856",
    );
    expect(llamadasSegunda).toHaveLength(1);
    expect(wrapper.text()).toContain("BD sin conexión.");
    expect(wrapper.text()).not.toContain("Ángel Antonio Apáez Acuña");
  });
});
