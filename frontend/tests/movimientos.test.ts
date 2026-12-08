import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import type { ListadoMovimientos, MovimientoLibro } from "@/api/movimientos";
import { descargadorCsv } from "@/lib/csv";
import { descargadorPdf } from "@/lib/pdf";
import MovimientosVista from "@/pages/MovimientosVista.vue";
import { crearTransaccion, respuestaJson } from "./helpers/bitacora";

function crearMovimientoLibro(sobreescritura: Partial<MovimientoLibro> = {}): MovimientoLibro {
  return {
    folio_operacion: "OP-2026-000101",
    fecha_hora: "2026-12-03T16:49:36-07:00",
    numero_cuenta: "6620318475",
    titular: "Ángel Antonio Apáez Acuña",
    tipo_movimiento: "RETIRO",
    tipo_operacion: "TRANSFERENCIA",
    importe: 500,
    saldo_resultante: 36869.5,
    contraparte: "2047391856",
    sistema_solicitante: "RES",
    concepto: "Cargo por hospedaje",
    ...sobreescritura,
  };
}

async function montarMovimientos(urlInicial = "/movimientos") {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/movimientos", name: "movimientos", component: MovimientosVista },
      { path: "/cuentas/:numero", name: "estado-cuenta", component: { template: "<div />" } },
    ],
  });
  await router.push(urlInicial);
  await router.isReady();
  const wrapper = mount(MovimientosVista, { global: { plugins: [router] } });
  await flushPromises();
  return { wrapper, router };
}

function llamadasMovimientos(fetchMock: { mock: { calls: unknown[][] } }): string[] {
  return fetchMock.mock.calls
    .map((args) => String(args[0]))
    .filter((url) => url.startsWith("/api/movimientos"));
}

describe("MovimientosVista (libro de movimientos)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-06T12:00:00-07:00"));
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("consulta /api/salud y /api/movimientos, muestra cargo negativo, Banco, enlaces y modal", async () => {
    const listado: ListadoMovimientos = {
      total: 2,
      limite: 100,
      desplazamiento: 0,
      movimientos: [
        crearMovimientoLibro(),
        crearMovimientoLibro({
          folio_operacion: "OP-2026-000201",
          numero_cuenta: "3514126802",
          titular: "Hotel Sierra Madre",
          tipo_movimiento: "DEPOSITO",
          tipo_operacion: "DEPOSITO",
          importe: 1250,
          saldo_resultante: 51250,
          contraparte: null,
          sistema_solicitante: "BCO",
          concepto: "Recarga de ventanilla",
        }),
      ],
    };

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const texto = String(url);
      if (texto === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      if (texto === "/api/transacciones/OP-2026-000101") {
        return respuestaJson({
          ...crearTransaccion({ folio_operacion: "OP-2026-000101" }),
          titular_origen: "Ángel Antonio Apáez Acuña",
          motivo_rechazo: null,
          fecha_hora_solicitud: "2026-12-03T16:49:30-07:00",
          movimientos: [],
        });
      }
      return respuestaJson(listado);
    });

    const { wrapper, router } = await montarMovimientos();

    expect(llamadasMovimientos(fetchMock)).toEqual(["/api/movimientos?limite=100&desplazamiento=0"]);
    expect(wrapper.text()).toContain("Solo lectura");
    expect(wrapper.get('[data-testid="estado-salud"]').text()).toContain("En línea");
    expect(wrapper.get('[data-testid="ultima-actualizacion"]').text()).toMatch(
      /Actualizado \d{2}:\d{2}:\d{2}/,
    );
    expect(wrapper.text()).toContain("2 registros");
    expect(wrapper.get('[data-testid="cargo-OP-2026-000101-RETIRO"]').text()).toBe("-$500.00");
    expect(wrapper.text()).toContain("$1,250.00");
    expect(wrapper.text()).toContain("Banco");
    expect(wrapper.find('a[href="/cuentas/6620318475"]').exists()).toBe(true);
    expect(wrapper.text()).toContain("Ángel Antonio Apáez Acuña");

    await wrapper.get('button[data-testid="folio-mov-OP-2026-000101-RETIRO"]').trigger("click");
    await flushPromises();

    expect(router.currentRoute.value.query.folio).toBe("OP-2026-000101");
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true);
    expect(llamadasMovimientos(fetchMock)).toHaveLength(1);
  });

  it("sincroniza filtros (q con debounce, cuenta de 10 dígitos, selects y fechas) con la URL", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      return respuestaJson({ total: 0, limite: 100, desplazamiento: 0, movimientos: [] });
    });

    const { wrapper, router } = await montarMovimientos();

    await wrapper.get('input[data-testid="filtro-q"]').setValue("hospedaje");
    expect(llamadasMovimientos(fetchMock)).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(320);
    await flushPromises();
    expect(llamadasMovimientos(fetchMock)).toHaveLength(2);

    const inputCuenta = wrapper.get('input[data-testid="filtro-cuenta"]');
    await inputCuenta.setValue("66203");
    await flushPromises();
    expect(llamadasMovimientos(fetchMock)).toHaveLength(2);

    await inputCuenta.setValue("6620318475");
    await flushPromises();
    expect(llamadasMovimientos(fetchMock)).toHaveLength(3);

    await wrapper.get('select[data-testid="filtro-tipo-movimiento"]').setValue("RETIRO");
    await flushPromises();
    await wrapper.get('select[data-testid="filtro-tipo-operacion"]').setValue("TRANSFERENCIA");
    await flushPromises();
    await wrapper.get('select[data-testid="filtro-sistema"]').setValue("BCO");
    await flushPromises();
    await wrapper.get('input[data-testid="filtro-desde"]').setValue("2026-12-01");
    await flushPromises();
    await wrapper.get('input[data-testid="filtro-hasta"]').setValue("2026-12-06");
    await flushPromises();

    const ultima = llamadasMovimientos(fetchMock).at(-1) ?? "";
    expect(ultima).toContain("q=hospedaje");
    expect(ultima).toContain("numero_cuenta=6620318475");
    expect(ultima).toContain("tipo_movimiento=RETIRO");
    expect(ultima).toContain("tipo_operacion=TRANSFERENCIA");
    expect(ultima).toContain("sistema_solicitante=BCO");
    expect(ultima).toContain("desde=2026-12-01");
    expect(ultima).toContain("hasta=2026-12-06");
    expect(router.currentRoute.value.query).toEqual({
      q: "hospedaje",
      numero_cuenta: "6620318475",
      tipo_movimiento: "RETIRO",
      tipo_operacion: "TRANSFERENCIA",
      sistema_solicitante: "BCO",
      desde: "2026-12-01",
      hasta: "2026-12-06",
    });

    await wrapper.get('button[data-testid="boton-limpiar-filtros"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({});
    expect(llamadasMovimientos(fetchMock).at(-1)).toBe(
      "/api/movimientos?limite=100&desplazamiento=0",
    );
  });

  it("pagina con 25/50/100 y maneja error 503 con Reintentar", async () => {
    let fallar = true;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      if (fallar) {
        return respuestaJson({ error: "SERVICIO_NO_DISPONIBLE", mensaje: "BD caída." }, 503);
      }
      return respuestaJson({
        total: 60,
        limite: 25,
        desplazamiento: 0,
        movimientos: [crearMovimientoLibro()],
      });
    });

    const { wrapper, router } = await montarMovimientos();
    expect(wrapper.text()).toContain("BD caída.");

    fallar = false;
    await wrapper.get('button[data-testid="boton-reintentar"]').trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("OP-2026-000101");

    await wrapper.get('select[data-testid="selector-limite"]').setValue("25");
    await flushPromises();
    expect(router.currentRoute.value.query.limite).toBe("25");

    await wrapper.get('button[data-testid="paginacion-siguiente"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.query.pagina).toBe("2");
    expect(llamadasMovimientos(fetchMock).at(-1)).toContain("limite=25&desplazamiento=25");
  });

  it("descarga CSV y exporta PDF de la página visible y muestra error si falla", async () => {
    const guardarCsv = vi.spyOn(descargadorCsv, "guardar").mockImplementation(() => {});
    const guardarPdf = vi.spyOn(descargadorPdf, "guardar").mockImplementation(() => {});

    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      return respuestaJson({
        total: 1,
        limite: 100,
        desplazamiento: 0,
        movimientos: [crearMovimientoLibro({ sistema_solicitante: "BCO" })],
      });
    });

    const { wrapper } = await montarMovimientos();

    const botonCsv = wrapper.get('button[data-testid="boton-descargar-csv"]');
    const botonPdf = wrapper.get('button[data-testid="boton-exportar-pdf"]');
    expect(botonCsv.attributes("disabled")).toBeUndefined();
    expect(botonPdf.attributes("disabled")).toBeUndefined();

    await botonCsv.trigger("click");
    await flushPromises();
    expect(guardarCsv).toHaveBeenCalledTimes(1);
    expect(guardarCsv.mock.calls[0]?.[1]).toBe("movimientos_2026-12-06.csv");
    expect(guardarCsv.mock.calls[0]?.[0]?.startsWith("\uFEFF")).toBe(true);

    await botonPdf.trigger("click");
    await flushPromises();
    expect(guardarPdf).toHaveBeenCalledTimes(1);
    expect(guardarPdf.mock.calls[0]?.[1]).toBe("movimientos_2026-12-06.pdf");

    guardarPdf.mockImplementationOnce(() => {
      throw new Error("fallo");
    });
    await botonPdf.trigger("click");
    await flushPromises();
    expect(wrapper.get('[data-testid="error-exportacion"]').text()).toContain(
      "No se pudo generar el PDF",
    );
  });

  it("deshabilita los botones de exportación cuando no hay movimientos", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      return respuestaJson({ total: 0, limite: 100, desplazamiento: 0, movimientos: [] });
    });

    const { wrapper } = await montarMovimientos();
    expect(wrapper.get('button[data-testid="boton-descargar-csv"]').attributes("disabled")).toBeDefined();
    expect(wrapper.get('button[data-testid="boton-exportar-pdf"]').attributes("disabled")).toBeDefined();
  });

  it("limpia filtro de cuenta al borrar paso a paso, sanea entrada no numérica y preserva filtro en modal", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const texto = String(url);
      if (texto === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      if (texto.startsWith("/api/transacciones/")) {
        return respuestaJson({
          ...crearTransaccion({ folio_operacion: "OP-2026-000101" }),
          titular_origen: "Ángel Antonio Apáez Acuña",
          motivo_rechazo: null,
          fecha_hora_solicitud: "2026-12-03T16:49:30-07:00",
          movimientos: [],
        });
      }
      return respuestaJson({
        total: 1,
        limite: 100,
        desplazamiento: 0,
        movimientos: [crearMovimientoLibro()],
      });
    });

    const { wrapper, router } = await montarMovimientos();
    const inputCuenta = wrapper.get('input[data-testid="filtro-cuenta"]');
    const elementoInput = inputCuenta.element as HTMLInputElement;

    // Caracteres no numéricos no permanecen en el DOM del input.
    await inputCuenta.setValue("abc");
    expect(elementoInput.value).toBe("");
    expect(llamadasMovimientos(fetchMock)).toHaveLength(1);

    // Filtrar con 10 dígitos, editar parcialmente y abrir modal debe preservar numero_cuenta en URL.
    await inputCuenta.setValue("6620318475");
    await flushPromises();
    expect(router.currentRoute.value.query.numero_cuenta).toBe("6620318475");
    expect(llamadasMovimientos(fetchMock)).toHaveLength(2);

    await inputCuenta.setValue("66203");
    await flushPromises();
    expect(llamadasMovimientos(fetchMock)).toHaveLength(2);

    await wrapper.get('button[data-testid="folio-mov-OP-2026-000101-RETIRO"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.query).toEqual({
      numero_cuenta: "6620318475",
      folio: "OP-2026-000101",
    });

    // Cerrar modal y borrar hasta vacío desde un estado parcialmente editado debe recargar sin filtro.
    await inputCuenta.setValue("");
    await flushPromises();
    expect(llamadasMovimientos(fetchMock)).toHaveLength(3);
    expect(llamadasMovimientos(fetchMock).at(-1)).toBe(
      "/api/movimientos?limite=100&desplazamiento=0",
    );
    expect(router.currentRoute.value.query.numero_cuenta).toBeUndefined();
  });

  it("renderiza ambos movimientos de una transferencia con data-testid únicos", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      return respuestaJson({
        total: 2,
        limite: 100,
        desplazamiento: 0,
        movimientos: [
          crearMovimientoLibro({
            folio_operacion: "OP-2026-000300",
            numero_cuenta: "6620318475",
            tipo_movimiento: "RETIRO",
            contraparte: "2047391856",
          }),
          crearMovimientoLibro({
            folio_operacion: "OP-2026-000300",
            numero_cuenta: "2047391856",
            titular: "Consultoría Tech",
            tipo_movimiento: "DEPOSITO",
            contraparte: "6620318475",
          }),
        ],
      });
    });

    const { wrapper } = await montarMovimientos();
    expect(wrapper.findAll("tbody tr")).toHaveLength(2);
    expect(wrapper.find('[data-testid="folio-mov-OP-2026-000300-RETIRO"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="folio-mov-OP-2026-000300-DEPOSITO"]').exists()).toBe(true);
    expect(wrapper.get('[data-testid="cargo-OP-2026-000300-RETIRO"]').text()).toBe("-$500.00");
    expect(wrapper.get('[data-testid="cargo-OP-2026-000300-DEPOSITO"]').text()).toBe("");
  });
});
