import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import type { DetalleTransaccion, ResumenTransaccion } from "@/api/transacciones";
import { descargadorPdf } from "@/lib/pdf";
import BitacoraVista from "@/pages/BitacoraVista.vue";

function crearResumenBase(sobreescritura: Partial<ResumenTransaccion> = {}): ResumenTransaccion {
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

function crearDetalleBase(sobreescritura: Partial<DetalleTransaccion> = {}): DetalleTransaccion {
  return {
    ...crearResumenBase(),
    titular_origen: "Mariana Salcido Ruiz",
    motivo_rechazo: null,
    fecha_hora_solicitud: "2026-11-15T09:04:10-07:00",
    movimientos: [
      {
        tipo_movimiento: "RETIRO",
        numero_cuenta: "3514126802",
        importe: 16650.0,
        saldo_resultante: 33350.0,
      },
      {
        tipo_movimiento: "DEPOSITO",
        numero_cuenta: "8103021410",
        importe: 16650.0,
        saldo_resultante: 116650.0,
      },
    ],
    ...sobreescritura,
  };
}

function respuestaJson(cuerpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("ModalComprobante y formatos oficiales FR06-04 / FR06-03", () => {
  const descriptorClipboardOriginal = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  let wrapperActivo: ReturnType<typeof mount> | null = null;

  async function montarBitacora() {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: "/", name: "transacciones", component: BitacoraVista }],
    });
    await router.push("/");
    await router.isReady();
    wrapperActivo = mount(BitacoraVista, {
      attachTo: document.body,
      global: { plugins: [router] },
    });
    return { wrapper: wrapperActivo, router };
  }

  afterEach(() => {
    wrapperActivo?.unmount();
    wrapperActivo = null;
    expect(document.body.style.overflow).toBe("");
    vi.restoreAllMocks();
    document.body.innerHTML = "";
    if (descriptorClipboardOriginal) {
      Object.defineProperty(navigator, "clipboard", descriptorClipboardOriginal);
    } else {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("abre FR06-04 por defecto con casillas marcadas, copia folio, descarga PDF y sincroniza ?folio=", async () => {
    const detalle = crearDetalleBase();

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const ruta = String(url);
      if (ruta === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      if (ruta === "/api/transacciones/OP-2026-000101") return respuestaJson(detalle);
      return respuestaJson({
        total: 1,
        limite: 100,
        desplazamiento: 0,
        transacciones: [crearResumenBase()],
      });
    });

    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock },
      configurable: true,
    });
    const guardarPdfSpy = vi.spyOn(descargadorPdf, "guardar").mockImplementation(() => {});

    const { wrapper, router } = await montarBitacora();
    await flushPromises();

    const botonDetalle = wrapper.get('button[aria-label="Ver detalle de OP-2026-000101"]');
    (botonDetalle.element as HTMLButtonElement).focus();
    await botonDetalle.trigger("click");
    await flushPromises();

    expect(router.currentRoute.value.query.folio).toBe("OP-2026-000101");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/transacciones/OP-2026-000101",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    const dialogo = wrapper.get('[role="dialog"]');
    expect(dialogo.attributes("aria-modal")).toBe("true");
    expect(dialogo.text()).toContain("COMPROBANTE DE TRANSACCIÓN");
    expect(dialogo.text()).toContain("FR06-04");
    expect(dialogo.text()).toContain("OP-2026-000101");
    expect(dialogo.text()).toContain("RES-2026-000001");
    expect(dialogo.text()).toContain("15/11/2026");
    expect(dialogo.text()).toContain("09:04:12");

    const btnCopiarFolio = dialogo.get('button[data-testid="boton-copiar-folio-modal"]');
    await btnCopiarFolio.trigger("click");
    await flushPromises();
    expect(writeTextMock).toHaveBeenCalledWith("OP-2026-000101");
    expect(btnCopiarFolio.text()).toContain("Copiado");

    expect(
      dialogo.get('[data-testid="casilla-tipo-TRANSFERENCIA"]').attributes("aria-checked"),
    ).toBe("true");
    expect(dialogo.get('[data-testid="casilla-tipo-DEPOSITO"]').attributes("aria-checked")).toBe(
      "false",
    );
    expect(dialogo.get('[data-testid="casilla-tipo-RETIRO"]').attributes("aria-checked")).toBe(
      "false",
    );
    expect(
      dialogo.get('[data-testid="casilla-estatus-APROBADA"]').attributes("aria-checked"),
    ).toBe("true");
    expect(
      dialogo.get('[data-testid="casilla-estatus-RECHAZADA"]').attributes("aria-checked"),
    ).toBe("false");

    expect(dialogo.text()).toContain("Movimientos generados");
    expect(dialogo.text()).toContain("$33,350.00");
    expect(dialogo.text()).toContain("$116,650.00");

    await dialogo.get('button[data-testid="boton-pdf-modal"]').trigger("click");
    await flushPromises();
    expect(guardarPdfSpy).toHaveBeenLastCalledWith(
      expect.anything(),
      "FR06-04_OP-2026-000101.pdf",
    );

    await dialogo.get('button[data-testid="tab-fr0603"]').trigger("click");
    expect(dialogo.text()).toContain("SOLICITUD DE TRANSFERENCIA");
    expect(dialogo.text()).toContain("Mariana Salcido Ruiz");
    expect(dialogo.text()).toContain("09:04:10");
    expect(dialogo.text()).toContain("Pago reservación SMR-2026-00142");

    await dialogo.get('button[data-testid="boton-pdf-modal"]').trigger("click");
    await flushPromises();
    expect(guardarPdfSpy).toHaveBeenLastCalledWith(
      expect.anything(),
      "FR06-03_RES-2026-000001.pdf",
    );

    // Cierra con Escape, limpia ?folio= y restaura el foco al disparador
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await flushPromises();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    expect(router.currentRoute.value.query.folio).toBeUndefined();
    expect(document.activeElement).toBe(botonDetalle.element);

    // Al reabrir antes de 1.5 s, el estado de copia se reinicia
    await botonDetalle.trigger("click");
    await flushPromises();
    expect(wrapper.get('button[data-testid="boton-copiar-folio-modal"]').text()).toContain(
      "Copiar folio",
    );
  });

  it("muestra alerta de rechazo, estado sin movimientos y guiones en campos nulos de R06", async () => {
    const detalleR06 = crearDetalleBase({
      folio_operacion: "OP-2026-000102",
      folio_solicitud: null,
      fecha_hora: "2026-11-18T11:20:05-07:00",
      tipo_operacion: "RETIRO",
      cuenta_origen: null,
      cuenta_destino: null,
      importe: null,
      estatus: "RECHAZADA",
      codigo_rechazo: "R06",
      sistema_solicitante: null,
      concepto: null,
      titular_origen: null,
      motivo_rechazo: "Datos obligatorios faltantes o importe inválido",
      fecha_hora_solicitud: null,
      movimientos: [],
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const ruta = String(url);
      if (ruta === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      if (ruta === "/api/transacciones/OP-2026-000102") return respuestaJson(detalleR06);
      return respuestaJson({
        total: 1,
        limite: 100,
        desplazamiento: 0,
        transacciones: [
          crearResumenBase({
            folio_operacion: "OP-2026-000102",
            folio_solicitud: null,
            tipo_operacion: "RETIRO",
            cuenta_origen: null,
            cuenta_destino: null,
            importe: null,
            estatus: "RECHAZADA",
            codigo_rechazo: "R06",
            sistema_solicitante: null,
            concepto: null,
          }),
        ],
      });
    });

    const { wrapper } = await montarBitacora();
    await flushPromises();

    await wrapper.get('button[aria-label="Ver detalle de OP-2026-000102"]').trigger("click");
    await flushPromises();

    const dialogo = wrapper.get('[role="dialog"]');
    expect(dialogo.text()).toContain("R06");
    expect(dialogo.text()).toContain("Datos obligatorios faltantes o importe inválido");
    expect(
      dialogo.get('[data-testid="casilla-estatus-RECHAZADA"]').attributes("aria-checked"),
    ).toBe("true");
    expect(dialogo.get('[data-testid="casilla-tipo-RETIRO"]').attributes("aria-checked")).toBe(
      "true",
    );
    expect(dialogo.text()).toContain("Sin movimientos");
    expect(dialogo.text()).toContain("Una transacción rechazada no genera movimientos.");

    await dialogo.get('button[data-testid="tab-fr0603"]').trigger("click");
    expect(dialogo.get('[data-testid="fr03-titular-origen"]').text()).toBe("—");
    expect(dialogo.get('[data-testid="fr03-fecha"]').text()).toBe("—");

    await dialogo.get('button[data-testid="cerrar-modal"]').trigger("click");
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
  });

  it("cierra al hacer clic en el fondo y muestra error cuando el backend responde 404", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const ruta = String(url);
      if (ruta === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      if (ruta === "/api/transacciones/OP-2026-000101") {
        return respuestaJson(
          {
            error: "TRANSACCION_NO_ENCONTRADA",
            mensaje: "No existe la transacción solicitada.",
          },
          404,
        );
      }
      return respuestaJson({
        total: 1,
        limite: 100,
        desplazamiento: 0,
        transacciones: [crearResumenBase()],
      });
    });

    const { wrapper } = await montarBitacora();
    await flushPromises();

    await wrapper.get("tbody tr").trigger("click");
    await flushPromises();

    const dialogo = wrapper.get('[role="dialog"]');
    expect(dialogo.text()).toContain("No existe la transacción solicitada.");

    await wrapper.get('[data-testid="backdrop-modal"]').trigger("click");
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
  });

  it("bloquea el scroll del body y atrapa Tab y Shift+Tab dentro del diálogo", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const ruta = String(url);
      if (ruta === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      if (ruta === "/api/transacciones/OP-2026-000101") return respuestaJson(crearDetalleBase());
      return respuestaJson({
        total: 1,
        limite: 100,
        desplazamiento: 0,
        transacciones: [crearResumenBase()],
      });
    });

    const { wrapper } = await montarBitacora();
    await flushPromises();

    expect(document.body.style.overflow).toBe("");

    await wrapper.get('button[aria-label="Ver detalle de OP-2026-000101"]').trigger("click");
    await flushPromises();

    expect(document.body.style.overflow).toBe("hidden");

    const primero = wrapper.get('button[data-testid="boton-copiar-folio-modal"]')
      .element as HTMLElement;
    const ultimo = wrapper.get('button[data-testid="boton-pdf-modal"]').element as HTMLElement;

    ultimo.focus();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", cancelable: true }));
    expect(document.activeElement).toBe(primero);

    primero.focus();
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, cancelable: true }),
    );
    expect(document.activeElement).toBe(ultimo);

    await wrapper.get('button[data-testid="cerrar-modal"]').trigger("click");
    expect(document.body.style.overflow).toBe("");
  });

  it("si falla copiar el folio lo muestra en el botón y lo anuncia", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const ruta = String(url);
      if (ruta === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      if (ruta === "/api/transacciones/OP-2026-000101") return respuestaJson(crearDetalleBase());
      return respuestaJson({
        total: 1,
        limite: 100,
        desplazamiento: 0,
        transacciones: [crearResumenBase()],
      });
    });
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockRejectedValue(new Error("denegado")) },
      configurable: true,
    });

    const { wrapper } = await montarBitacora();
    await flushPromises();
    await wrapper.get('button[aria-label="Ver detalle de OP-2026-000101"]').trigger("click");
    await flushPromises();

    const dialogo = wrapper.get('[role="dialog"]');
    await dialogo.get('button[data-testid="boton-copiar-folio-modal"]').trigger("click");
    await flushPromises();

    expect(dialogo.get('button[data-testid="boton-copiar-folio-modal"]').text()).toContain(
      "No se pudo copiar",
    );
    expect(dialogo.get('span.sr-only[role="status"]').text()).toBe("No se pudo copiar el folio");
  });

  it("aborta petición previa, descarta respuesta tardía al cambiar folio y restaura scroll al desmontar", async () => {
    const senales: AbortSignal[] = [];
    const resolvedores: ((r: Response) => void)[] = [];

    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const ruta = String(url);
      if (ruta === "/api/salud") return Promise.resolve(respuestaJson({ estatus: "ok", base_de_datos: "ok" }));
      if (ruta.startsWith("/api/transacciones/")) {
        const signal = init?.signal as AbortSignal;
        senales.push(signal);
        return new Promise((resolve) => resolvedores.push(resolve));
      }
      return Promise.resolve(
        respuestaJson({
          total: 2,
          limite: 100,
          desplazamiento: 0,
          transacciones: [
            crearResumenBase(),
            crearResumenBase({ folio_operacion: "OP-2026-000102" }),
          ],
        }),
      );
    });

    const { wrapper, router } = await montarBitacora();
    await flushPromises();

    await router.replace({ query: { folio: "OP-2026-000101" } });
    await flushPromises();
    expect(document.body.style.overflow).toBe("hidden");
    expect(senales[0]?.aborted).toBe(false);

    await router.replace({ query: { folio: "OP-2026-000102" } });
    await flushPromises();
    expect(senales[0]?.aborted).toBe(true);

    resolvedores[1]?.(
      respuestaJson(
        crearDetalleBase({
          folio_operacion: "OP-2026-000102",
          titular_origen: "Titular Segundo",
        }),
      ),
    );
    await flushPromises();
    resolvedores[0]?.(
      respuestaJson(
        crearDetalleBase({
          folio_operacion: "OP-2026-000101",
          titular_origen: "Titular Tardío",
        }),
      ),
    );
    await flushPromises();

    const dialogo = wrapper.get('[role="dialog"]');
    await dialogo.get('button[data-testid="tab-fr0603"]').trigger("click");
    expect(dialogo.get('[data-testid="fr03-titular-origen"]').text()).toBe("Titular Segundo");

    wrapper.unmount();
    wrapperActivo = null;
    expect(document.body.style.overflow).toBe("");
  });

  it("muestra error al fallar el PDF del modal y alerta ante 503 al consultar detalle", async () => {
    let detalleFalla = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const ruta = String(url);
      if (ruta === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      if (ruta === "/api/transacciones/OP-2026-000101") {
        return detalleFalla
          ? respuestaJson({ error: "SERVICIO_NO_DISPONIBLE", mensaje: "BD caída" }, 503)
          : respuestaJson(crearDetalleBase());
      }
      return respuestaJson({
        total: 1,
        limite: 100,
        desplazamiento: 0,
        transacciones: [crearResumenBase()],
      });
    });
    vi.spyOn(descargadorPdf, "guardar").mockImplementation(() => {
      throw new Error("bloqueado");
    });

    const { wrapper } = await montarBitacora();
    await flushPromises();

    await wrapper.get('button[aria-label="Ver detalle de OP-2026-000101"]').trigger("click");
    await flushPromises();

    const dialogo = wrapper.get('[role="dialog"]');
    await dialogo.get('button[data-testid="boton-pdf-modal"]').trigger("click");
    await flushPromises();
    expect(dialogo.text()).toContain("No se pudo generar el PDF del formato.");

    await dialogo.get('button[data-testid="cerrar-modal"]').trigger("click");
    await flushPromises();

    detalleFalla = true;
    await wrapper.get('button[aria-label="Ver detalle de OP-2026-000101"]').trigger("click");
    await flushPromises();
    expect(wrapper.get('[role="dialog"] [role="alert"]').text()).toContain("BD caída");
  });

  it("aborta petición en vuelo al desmontar y muestra mensaje genérico ante error de red", async () => {
    let senalDetalle: AbortSignal | undefined;
    let errorRed = false;

    vi.spyOn(globalThis, "fetch").mockImplementation((url, init) => {
      const ruta = String(url);
      if (ruta === "/api/salud") return Promise.resolve(respuestaJson({ estatus: "ok", base_de_datos: "ok" }));
      if (ruta.startsWith("/api/transacciones/")) {
        if (errorRed) return Promise.reject(new TypeError("Failed to fetch"));
        senalDetalle = init?.signal as AbortSignal;
        return new Promise<Response>(() => {});
      }
      return Promise.resolve(
        respuestaJson({
          total: 1,
          limite: 100,
          desplazamiento: 0,
          transacciones: [crearResumenBase()],
        }),
      );
    });

    const { wrapper } = await montarBitacora();
    await flushPromises();

    await wrapper.get('button[aria-label="Ver detalle de OP-2026-000101"]').trigger("click");
    await flushPromises();
    expect(document.body.style.overflow).toBe("hidden");
    expect(senalDetalle?.aborted).toBe(false);

    wrapper.unmount();
    wrapperActivo = null;
    expect(senalDetalle?.aborted).toBe(true);
    expect(document.body.style.overflow).toBe("");

    errorRed = true;
    const segunda = await montarBitacora();
    await flushPromises();
    await segunda.wrapper
      .get('button[aria-label="Ver detalle de OP-2026-000101"]')
      .trigger("click");
    await flushPromises();
    expect(segunda.wrapper.get('[role="dialog"] [role="alert"]').text()).toContain(
      "No se pudo consultar el detalle de la transacción.",
    );
  });
});
