import { flushPromises } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

import {
  crearTransaccion,
  listadoDeUno,
  llamadasTransacciones,
  respuestaJson,
  simularApi,
  usarEntornoBitacora,
} from "./helpers/bitacora";

describe("BitacoraVista — paginación y tamaño de página (IG 6.1)", () => {
  const { montarConRuta } = usarEntornoBitacora();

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

  it("una búsqueda pendiente no duplica la petición al pulsar Actualizar y reinicia a la página 1", async () => {
    const fetchMock = simularApi({ ...listadoDeUno(), total: 300 });

    const { wrapper, router } = await montarConRuta("/?pagina=2");
    await flushPromises();
    await wrapper.get('input[data-testid="filtro-q"]').setValue("abc");
    await wrapper.get('button[data-testid="boton-actualizar"]').trigger("click");
    await flushPromises();
    await vi.advanceTimersByTimeAsync(350);
    await flushPromises();

    expect(router.currentRoute.value.query).toEqual({ q: "abc" });
    expect(llamadasTransacciones(fetchMock)).toEqual([
      "/api/transacciones?limite=100&desplazamiento=100",
      "/api/transacciones?q=abc&limite=100&desplazamiento=0",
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

  it("si falla el cambio de página o tamaño con 503, el resumen y los botones mantienen la página de las filas visibles", async () => {
    let fallar = false;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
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
        total: 300,
        limite: 100,
        desplazamiento: 0,
        transacciones: Array.from({ length: 100 }, (_, i) =>
          crearTransaccion({ folio_operacion: `OP-2026-${String(i + 1).padStart(6, "0")}` }),
        ),
      });
    });

    const { wrapper } = await montarConRuta();
    await flushPromises();
    expect(wrapper.get('[data-testid="resumen-paginacion"]').text()).toBe(
      "Mostrando 1–100 de 300 (página 1 de 3)",
    );

    fallar = true;
    await wrapper.get('button[data-testid="paginacion-siguiente"]').trigger("click");
    await flushPromises();
    expect(wrapper.get('[data-testid="resumen-paginacion"]').text()).toBe(
      "Mostrando 1–100 de 300 (página 1 de 3)",
    );
    expect(
      wrapper.get('button[data-testid="paginacion-anterior"]').attributes("disabled"),
    ).toBeDefined();

    // Un segundo clic en Siguiente vuelve a pedir la página 2 (desplazamiento=100), no la 3.
    await wrapper.get('button[data-testid="paginacion-siguiente"]').trigger("click");
    await flushPromises();
    expect(llamadasTransacciones(fetchMock).at(-1)).toBe(
      "/api/transacciones?limite=100&desplazamiento=100",
    );

    await wrapper.get('select[data-testid="selector-limite"]').setValue("25");
    await flushPromises();
    expect(wrapper.get('[data-testid="resumen-paginacion"]').text()).toBe(
      "Mostrando 1–100 de 300 (página 1 de 3)",
    );
  });

  it("si una página mayor a 1 queda vacía con total=0 vuelve a página 1 sin bucle", async () => {
    const fetchMock = simularApi({ total: 0, limite: 100, desplazamiento: 0, transacciones: [] });

    const { wrapper, router } = await montarConRuta("/?pagina=3");
    await flushPromises();

    expect(router.currentRoute.value.query.pagina).toBeUndefined();
    expect(llamadasTransacciones(fetchMock)).toEqual([
      "/api/transacciones?limite=100&desplazamiento=200",
      "/api/transacciones?limite=100&desplazamiento=0",
    ]);
    expect(wrapper.text()).toContain("Aún no hay transacciones registradas");
  });

  it("si la página solicitada excede el total salta a la última página válida mayor a 1", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const texto = String(url);
      if (texto === "/api/salud") {
        return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      }
      if (texto.includes("desplazamiento=100")) {
        return respuestaJson({
          total: 60,
          limite: 25,
          desplazamiento: 100,
          transacciones: [],
        });
      }
      return respuestaJson({
        total: 60,
        limite: 25,
        desplazamiento: 50,
        transacciones: Array.from({ length: 10 }, (_, i) =>
          crearTransaccion({ folio_operacion: `OP-2026-${String(i + 51).padStart(6, "0")}` }),
        ),
      });
    });

    const { wrapper, router } = await montarConRuta("/?limite=25&pagina=5");
    await flushPromises();

    expect(router.currentRoute.value.query).toEqual({ limite: "25", pagina: "3" });
    expect(llamadasTransacciones(fetchMock)).toEqual([
      "/api/transacciones?limite=25&desplazamiento=100",
      "/api/transacciones?limite=25&desplazamiento=50",
    ]);
    expect(wrapper.get('[data-testid="resumen-paginacion"]').text()).toBe(
      "Mostrando 51–60 de 60 (página 3 de 3)",
    );
  });

  it("tras un 503 al ampliar tamaño de página, Siguiente sigue activo y avanza con el tamaño aplicado", async () => {
    let fallar = false;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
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
        total: 60,
        limite: 25,
        desplazamiento: 0,
        transacciones: Array.from({ length: 25 }, (_, i) =>
          crearTransaccion({ folio_operacion: `OP-2026-${String(i + 1).padStart(6, "0")}` }),
        ),
      });
    });

    const { wrapper } = await montarConRuta("/?limite=25");
    await flushPromises();

    fallar = true;
    await wrapper.get('select[data-testid="selector-limite"]').setValue("100");
    await flushPromises();

    const btnSiguiente = wrapper.get('button[data-testid="paginacion-siguiente"]');
    expect(btnSiguiente.attributes("disabled")).toBeUndefined();

    await btnSiguiente.trigger("click");
    await flushPromises();
    expect(llamadasTransacciones(fetchMock).at(-1)).toBe(
      "/api/transacciones?limite=25&desplazamiento=25",
    );
  });

  it("tras un 503 al reducir tamaño en la última página, Siguiente sigue deshabilitado y Reintentar conserva el nuevo tamaño", async () => {
    let fallar = false;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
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
        desplazamiento: 100,
        transacciones: Array.from({ length: 50 }, (_, i) =>
          crearTransaccion({ folio_operacion: `OP-2026-${String(i + 101).padStart(6, "0")}` }),
        ),
      });
    });

    const { wrapper } = await montarConRuta("/?limite=100&pagina=2");
    await flushPromises();

    fallar = true;
    await wrapper.get('select[data-testid="selector-limite"]').setValue("25");
    await flushPromises();

    expect(
      wrapper.get('button[data-testid="paginacion-siguiente"]').attributes("disabled"),
    ).toBeDefined();

    await wrapper.get('button[data-testid="boton-reintentar"]').trigger("click");
    await flushPromises();
    expect(llamadasTransacciones(fetchMock).at(-1)).toBe(
      "/api/transacciones?limite=25&desplazamiento=0",
    );

    await wrapper.get('button[data-testid="paginacion-anterior"]').trigger("click");
    await flushPromises();
    expect(llamadasTransacciones(fetchMock).at(-1)).toBe(
      "/api/transacciones?limite=100&desplazamiento=0",
    );
  });
});
