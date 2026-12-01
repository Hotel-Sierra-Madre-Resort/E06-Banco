import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";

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
  let wrapperActivo: ReturnType<typeof mount> | null = null;

  function montarBitacora() {
    wrapperActivo = mount(BitacoraVista, { attachTo: document.body });
    return wrapperActivo;
  }

  afterEach(() => {
    wrapperActivo?.unmount();
    wrapperActivo = null;
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("abre FR06-04 por defecto con casillas marcadas, movimientos y descarga PDF por pestaña", async () => {
    const detalle = crearDetalleBase();

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        respuestaJson({
          total: 1,
          limite: 100,
          desplazamiento: 0,
          transacciones: [crearResumenBase()],
        }),
      )
      .mockResolvedValueOnce(respuestaJson(detalle));

    const guardarPdfSpy = vi.spyOn(descargadorPdf, "guardar").mockImplementation(() => {});

    const wrapper = montarBitacora();
    await flushPromises();

    const botonDetalle = wrapper.get('button[aria-label="Ver detalle de OP-2026-000101"]');
    (botonDetalle.element as HTMLButtonElement).focus();
    await botonDetalle.trigger("click");
    await flushPromises();

    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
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

    // Cierra con Escape y restaura el foco al disparador
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await flushPromises();
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    expect(document.activeElement).toBe(botonDetalle.element);

    wrapper.unmount();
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

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        respuestaJson({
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
        }),
      )
      .mockResolvedValueOnce(respuestaJson(detalleR06));

    const wrapper = montarBitacora();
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

    // Cierre al hacer clic en el botón cerrar
    await dialogo.get('button[data-testid="cerrar-modal"]').trigger("click");
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
  });

  it("cierra al hacer clic en el fondo y muestra error cuando el backend responde 404", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        respuestaJson({
          total: 1,
          limite: 100,
          desplazamiento: 0,
          transacciones: [crearResumenBase()],
        }),
      )
      .mockResolvedValueOnce(
        respuestaJson(
          {
            error: "TRANSACCION_NO_ENCONTRADA",
            mensaje: "No existe la transacción solicitada.",
          },
          404,
        ),
      );

    const wrapper = montarBitacora();
    await flushPromises();

    await wrapper.get("tbody tr").trigger("click");
    await flushPromises();

    const dialogo = wrapper.get('[role="dialog"]');
    expect(dialogo.text()).toContain("No existe la transacción solicitada.");

    await wrapper.get('[data-testid="backdrop-modal"]').trigger("click");
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
  });

  it("bloquea el scroll del body y atrapa Tab y Shift+Tab dentro del diálogo", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        respuestaJson({
          total: 1,
          limite: 100,
          desplazamiento: 0,
          transacciones: [crearResumenBase()],
        }),
      )
      .mockResolvedValueOnce(respuestaJson(crearDetalleBase()));

    const wrapper = montarBitacora();
    await flushPromises();

    expect(document.body.style.overflow).toBe("");

    await wrapper.get('button[aria-label="Ver detalle de OP-2026-000101"]').trigger("click");
    await flushPromises();

    expect(document.body.style.overflow).toBe("hidden");

    const botonCerrar = wrapper.get('button[data-testid="cerrar-modal"]').element as HTMLElement;
    const botonPdf = wrapper.get('button[data-testid="boton-pdf-modal"]').element as HTMLElement;

    botonPdf.focus();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", cancelable: true }));
    expect(document.activeElement).toBe(botonCerrar);

    botonCerrar.focus();
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, cancelable: true }),
    );
    expect(document.activeElement).toBe(botonPdf);

    await wrapper.get('button[data-testid="cerrar-modal"]').trigger("click");
    expect(document.body.style.overflow).toBe("");

    wrapper.unmount();
  });
});
