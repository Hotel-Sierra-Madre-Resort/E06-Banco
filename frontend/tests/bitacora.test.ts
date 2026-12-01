import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ListadoTransacciones, ResumenTransaccion } from "@/api/transacciones";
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

describe("BitacoraVista (IG 6.1)", () => {
  const descriptorClipboardOriginal = Object.getOwnPropertyDescriptor(navigator, "clipboard");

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
  });

  it("consulta GET /api/transacciones al cargar y renderiza columnas, badges e importes", async () => {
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

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(respuestaJson(listado));

    const wrapper = mount(BitacoraVista);
    await flushPromises();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      "/api/transacciones?limite=100&desplazamiento=0",
    );

    expect(wrapper.text()).toContain("Solo lectura");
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

  it("filtra por búsqueda con debounce, selects y reinicia con Limpiar filtros", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () =>
        respuestaJson({
          total: 0,
          limite: 100,
          desplazamiento: 0,
          transacciones: [],
        }),
      );

    const wrapper = mount(BitacoraVista);
    await flushPromises();

    const inputBusqueda = wrapper.get('input[data-testid="filtro-q"]');
    await inputBusqueda.setValue("SMR-142");

    // Antes del debounce no debe disparar nueva petición
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(320);
    await flushPromises();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("q=SMR-142");

    await wrapper.get('select[data-testid="filtro-estatus"]').setValue("RECHAZADA");
    await flushPromises();

    const urlTercera = String(fetchMock.mock.calls[2]?.[0]);
    expect(urlTercera).toContain("q=SMR-142");
    expect(urlTercera).toContain("estatus=RECHAZADA");
    expect(urlTercera).toContain("desplazamiento=0");

    await wrapper.get('select[data-testid="filtro-tipo"]').setValue("RETIRO");
    await flushPromises();
    expect(String(fetchMock.mock.calls[3]?.[0])).toContain("tipo_operacion=RETIRO");

    await wrapper.get('select[data-testid="filtro-sistema"]').setValue("RES");
    await flushPromises();
    expect(String(fetchMock.mock.calls[4]?.[0])).toContain("sistema_solicitante=RES");

    expect(wrapper.text()).toContain("No hay transacciones que coincidan");
    await wrapper.get('button[data-testid="boton-limpiar-filtros"]').trigger("click");
    await flushPromises();

    expect(String(fetchMock.mock.calls[5]?.[0])).toBe(
      "/api/transacciones?limite=100&desplazamiento=0",
    );
  });

  it("cancela la petición anterior en vuelo mediante AbortController al cambiar un filtro", async () => {
    const senales: AbortSignal[] = [];

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((_url, init) => {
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

    const wrapper = mount(BitacoraVista);
    await flushPromises();

    expect(senales[0]?.aborted).toBe(false);

    await wrapper.get('select[data-testid="filtro-estatus"]').setValue("APROBADA");
    await flushPromises();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(senales[0]?.aborted).toBe(true);
    expect(wrapper.text()).toContain("OP-2026-000999");
  });

  it("muestra paginación cuando total supera el límite y cambia desplazamiento", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        respuestaJson({
          total: 150,
          limite: 100,
          desplazamiento: 0,
          transacciones: [crearTransaccion()],
        }),
      )
      .mockResolvedValueOnce(
        respuestaJson({
          total: 150,
          limite: 100,
          desplazamiento: 100,
          transacciones: [crearTransaccion({ folio_operacion: "OP-2026-000201" })],
        }),
      );

    const wrapper = mount(BitacoraVista);
    await flushPromises();

    const btnSiguiente = wrapper.get('button[data-testid="paginacion-siguiente"]');
    const btnAnterior = wrapper.get('button[data-testid="paginacion-anterior"]');
    expect(btnAnterior.attributes("disabled")).toBeDefined();

    await btnSiguiente.trigger("click");
    await flushPromises();

    expect(String(fetchMock.mock.calls[1]?.[0])).toBe(
      "/api/transacciones?limite=100&desplazamiento=100",
    );
    expect(wrapper.text()).toContain("OP-2026-000201");
  });

  it("muestra alerta de error y permite reintentar cuando la API responde 503", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        respuestaJson(
          {
            error: "SERVICIO_NO_DISPONIBLE",
            mensaje: "El servicio no está disponible; intente de nuevo más tarde.",
          },
          503,
        ),
      )
      .mockResolvedValueOnce(
        respuestaJson({
          total: 1,
          limite: 100,
          desplazamiento: 0,
          transacciones: [crearTransaccion()],
        }),
      );

    const wrapper = mount(BitacoraVista);
    await flushPromises();

    expect(wrapper.text()).toContain("El servicio no está disponible");

    await wrapper.get('button[data-testid="boton-reintentar"]').trigger("click");
    await flushPromises();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(wrapper.text()).toContain("OP-2026-000101");
  });

  it("deshabilita Copiar CSV y Exportar PDF sin registros y exporta los visibles sin llamadas extra", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        respuestaJson({
          total: 0,
          limite: 100,
          desplazamiento: 0,
          transacciones: [],
        }),
      )
      .mockResolvedValueOnce(
        respuestaJson({
          total: 1,
          limite: 100,
          desplazamiento: 0,
          transacciones: [crearTransaccion()],
        }),
      );

    const writeTextMock = vi.fn().mockResolvedValueOnce(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true,
    });
    const savePdfSpy = vi.spyOn(descargadorPdf, "guardar").mockImplementation(() => {});

    const wrapper = mount(BitacoraVista);
    await flushPromises();

    const btnCsv = wrapper.get('button[data-testid="boton-copiar-csv"]');
    const btnPdf = wrapper.get('button[data-testid="boton-exportar-pdf"]');
    expect(btnCsv.attributes("disabled")).toBeDefined();
    expect(btnPdf.attributes("disabled")).toBeDefined();

    await wrapper.get('select[data-testid="filtro-estatus"]').setValue("APROBADA");
    await flushPromises();

    expect(btnCsv.attributes("disabled")).toBeUndefined();
    expect(btnPdf.attributes("disabled")).toBeUndefined();

    await btnCsv.trigger("click");
    await flushPromises();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(writeTextMock).toHaveBeenCalledTimes(1);
    expect(String(writeTextMock.mock.calls[0]?.[0])).toContain("OP-2026-000101");
    expect(btnCsv.text()).toContain("Copiado");

    await btnPdf.trigger("click");
    await flushPromises();
    expect(savePdfSpy).toHaveBeenCalledTimes(1);
    expect(String(savePdfSpy.mock.calls[0]?.[1])).toMatch(
      /^bitacora_transacciones_\d{4}-\d{2}-\d{2}\.pdf$/,
    );
  });

  it("limpia solo q sin disparar una segunda petición por debounce residual", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () =>
        respuestaJson({
          total: 1,
          limite: 100,
          desplazamiento: 0,
          transacciones: [crearTransaccion()],
        }),
      );

    const wrapper = mount(BitacoraVista);
    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await wrapper.get('input[data-testid="filtro-q"]').setValue("Mariana");
    await vi.advanceTimersByTimeAsync(320);
    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await wrapper.get('button[data-testid="boton-limpiar-filtros-barra"]').trigger("click");
    await flushPromises();
    await vi.advanceTimersByTimeAsync(350);
    await flushPromises();

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[2]?.[0])).toBe(
      "/api/transacciones?limite=100&desplazamiento=0",
    );
  });
});
