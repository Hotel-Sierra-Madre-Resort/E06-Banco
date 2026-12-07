import { flushPromises } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";

import type { ListadoTransacciones } from "@/api/transacciones";
import {
  crearTransaccion,
  llamadasTransacciones,
  respuestaJson,
  simularApi,
  usarEntornoBitacora,
} from "./helpers/bitacora";

describe("BitacoraVista — carga, filtros y URL (IG 6.1)", () => {
  const { montarConRuta } = usarEntornoBitacora();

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

  it("limpia solo q sin disparar una segunda petición por debounce residual", async () => {
    const fetchMock = simularApi();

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

  it("abrir o cambiar solo el folio no vuelve a pedir el listado", async () => {
    const fetchMock = simularApi();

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

  it("una navegación externa a / aplica el tamaño y la página predeterminados", async () => {
    const fetchMock = simularApi({
      total: 300,
      limite: 100,
      desplazamiento: 0,
      transacciones: [crearTransaccion()],
    });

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

  it("permite filtrar por BCO (Banco), hidrata ?sistema_solicitante=BCO y muestra Banco en la fila", async () => {
    const fetchMock = simularApi({
      total: 1,
      limite: 100,
      desplazamiento: 0,
      transacciones: [
        crearTransaccion({
          folio_operacion: "OP-2026-000201",
          folio_solicitud: "BCO-2026-000201",
          tipo_operacion: "DEPOSITO",
          cuenta_origen: "3514126802",
          cuenta_destino: "3514126802",
          sistema_solicitante: "BCO",
          concepto: "Recarga de ventanilla",
        }),
      ],
    });

    const { wrapper, router } = await montarConRuta("/?sistema_solicitante=BCO");
    await flushPromises();

    expect(llamadasTransacciones(fetchMock)[0]).toContain("sistema_solicitante=BCO");
    const opcionBanco = wrapper.find('select[data-testid="filtro-sistema"] option[value="BCO"]');
    expect(opcionBanco.exists()).toBe(true);
    expect(opcionBanco.text()).toBe("Banco");
    expect(wrapper.get("tbody tr").text()).toContain("Banco");

    await wrapper.get('select[data-testid="filtro-sistema"]').setValue("");
    await flushPromises();
    await wrapper.get('select[data-testid="filtro-sistema"]').setValue("BCO");
    await flushPromises();

    expect(router.currentRoute.value.query).toEqual({ sistema_solicitante: "BCO" });
    expect(llamadasTransacciones(fetchMock).at(-1)).toContain("sistema_solicitante=BCO");
  });
});
