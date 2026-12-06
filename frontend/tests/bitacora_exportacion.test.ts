import { flushPromises } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

import { descargadorCsv } from "@/lib/csv";
import { descargadorPdf, exportarBitacoraPdf } from "@/lib/pdf";
import {
  crearTransaccion,
  listadoDeUno,
  llamadasTransacciones,
  respuestaJson,
  simularApi,
  usarEntornoBitacora,
} from "./helpers/bitacora";

vi.mock("@/lib/pdf", async (importarOriginal) => {
  const original = await importarOriginal<typeof import("@/lib/pdf")>();
  return { ...original, exportarBitacoraPdf: vi.fn(original.exportarBitacoraPdf) };
});

describe("BitacoraVista — exportación, portapapeles y teclado (IG 6.1)", () => {
  const { montarConRuta } = usarEntornoBitacora(() => {
    vi.mocked(exportarBitacoraPdf).mockClear();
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
      return respuestaJson(listadoDeUno());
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

    await wrapper.get('button[data-testid="copiar-folio-OP-2026-000101"]').trigger("click");
    await flushPromises();
    expect(writeTextMock).toHaveBeenLastCalledWith("OP-2026-000101");
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    expect(llamadasTransacciones(fetchMock)).toHaveLength(2);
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

  it("tras un 503 al paginar o cambiar tamaño, el PDF usa la página de las filas visibles", async () => {
    vi.spyOn(descargadorPdf, "guardar").mockImplementation(() => {});
    let fallar = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") {
        return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      }
      if (fallar) {
        return respuestaJson(
          { error: "SERVICIO_NO_DISPONIBLE", mensaje: "No disponible" },
          503,
        );
      }
      return respuestaJson({
        total: 150,
        limite: 100,
        desplazamiento: 0,
        transacciones: [crearTransaccion()],
      });
    });

    const { wrapper } = await montarConRuta();
    await flushPromises();

    fallar = true;
    await wrapper.get('button[data-testid="paginacion-siguiente"]').trigger("click");
    await flushPromises();
    await wrapper.get('select[data-testid="selector-limite"]').setValue("25");
    await flushPromises();

    await wrapper.get('button[data-testid="boton-exportar-pdf"]').trigger("click");
    await flushPromises();

    expect(exportarBitacoraPdf).toHaveBeenCalledWith(
      expect.any(Array),
      expect.any(Object),
      expect.any(Date),
      { total: 150, paginaActual: 1, totalPaginas: 2 },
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
