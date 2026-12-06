import { afterEach, describe, expect, it, vi } from "vitest";

import {
  listarCuentas,
  obtenerDetalleCuenta,
  listarMovimientosCuenta,
} from "@/api/cuentas";
import { obtenerResumen } from "@/api/resumen";
import { consultarSalud } from "@/api/salud";
import {
  ErrorServicio,
  listarTransacciones,
  obtenerDetalleTransaccion,
} from "@/api/transacciones";

describe("clientes API del frontend", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("consultarSalud consulta /api/salud y propaga ErrorServicio ante 503", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ estatus: "ok", base_de_datos: "ok" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: "SERVICIO_NO_DISPONIBLE", mensaje: "BD sin conexión." }),
          {
            status: 503,
            headers: { "Content-Type": "application/json" },
          },
        ),
      );

    await expect(consultarSalud()).resolves.toEqual({ estatus: "ok", base_de_datos: "ok" });
    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/salud", { signal: undefined });

    await expect(consultarSalud()).rejects.toMatchObject({
      name: "ErrorServicio",
      codigo: "SERVICIO_NO_DISPONIBLE",
      estadoHttp: 503,
      message: "BD sin conexión.",
    });
  });

  it("listarTransacciones serializa codigo_rechazo, desde y hasta en la query", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ total: 0, limite: 25, desplazamiento: 25, transacciones: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await listarTransacciones({
      q: "SMR",
      estatus: "RECHAZADA",
      codigo_rechazo: "R03",
      desde: "2026-11-01",
      hasta: "2026-11-30",
      limite: 25,
      desplazamiento: 25,
    });

    const url = new URL(String(fetchMock.mock.calls[0]?.[0]), "http://localhost");
    expect(url.pathname).toBe("/api/transacciones");
    expect(url.searchParams.get("q")).toBe("SMR");
    expect(url.searchParams.get("estatus")).toBe("RECHAZADA");
    expect(url.searchParams.get("codigo_rechazo")).toBe("R03");
    expect(url.searchParams.get("desde")).toBe("2026-11-01");
    expect(url.searchParams.get("hasta")).toBe("2026-11-30");
    expect(url.searchParams.get("limite")).toBe("25");
    expect(url.searchParams.get("desplazamiento")).toBe("25");
  });

  it("listarTransacciones omite los filtros vacíos", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ total: 0, limite: 100, desplazamiento: 0, transacciones: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await listarTransacciones({
      q: "   ",
      estatus: "",
      codigo_rechazo: "",
      desde: "",
      hasta: "",
      limite: 100,
      desplazamiento: 0,
    });

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      "/api/transacciones?limite=100&desplazamiento=0",
    );
  });

  it("ante una respuesta sin JSON conserva el mensaje genérico y el estado HTTP", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("<html>502 Bad Gateway</html>", {
        status: 502,
        headers: { "Content-Type": "text/html" },
      }),
    );

    const error = await listarTransacciones({ limite: 100, desplazamiento: 0 }).catch(
      (causa: unknown) => causa,
    );

    expect(error).toBeInstanceOf(ErrorServicio);
    expect(error).toMatchObject({
      codigo: "ERROR_HTTP",
      estadoHttp: 502,
      message: "No se pudo completar la consulta de transacciones.",
    });
  });

  it("obtenerDetalleTransaccion codifica el folio y pasa la señal de cancelación", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ error: "TRANSACCION_NO_ENCONTRADA", mensaje: "No existe." }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const controlador = new AbortController();

    await expect(
      obtenerDetalleTransaccion("OP 2026/1", controlador.signal),
    ).rejects.toMatchObject({ codigo: "TRANSACCION_NO_ENCONTRADA", estadoHttp: 404 });
    expect(fetchMock).toHaveBeenCalledWith("/api/transacciones/OP%202026%2F1", {
      signal: controlador.signal,
    });
  });

  it("obtenerResumen serializa desde y hasta opcionales", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ desde: null, hasta: null, totales: {} }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ desde: "2026-11-01", hasta: "2026-11-30", totales: {} }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );

    await obtenerResumen({});
    await obtenerResumen({ desde: "2026-11-01", hasta: "2026-11-30" });

    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/resumen", { signal: undefined });
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/resumen?desde=2026-11-01&hasta=2026-11-30",
      { signal: undefined },
    );
  });

  it("listarCuentas, obtenerDetalleCuenta y listarMovimientosCuenta serializan filtros y propagan 404/503", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ total: 0, limite: 100, desplazamiento: 0, cuentas: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "CUENTA_NO_ENCONTRADA", mensaje: "No existe." }), {
          status: 404,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ numero_cuenta: "6620318475", movimientos: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "SERVICIO_NO_DISPONIBLE", mensaje: "Sin BD." }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      );

    await listarCuentas({
      q: " 6620 ",
      sistema: "RES",
      tipo_cliente: "GENERAL",
      estatus: "ACTIVA",
      limite: 50,
      desplazamiento: 100,
    });
    const urlListado = new URL(String(fetchMock.mock.calls[0]?.[0]), "http://localhost");
    expect(urlListado.pathname).toBe("/api/cuentas");
    expect(urlListado.searchParams.get("q")).toBe("6620");
    expect(urlListado.searchParams.get("sistema")).toBe("RES");
    expect(urlListado.searchParams.get("tipo_cliente")).toBe("GENERAL");
    expect(urlListado.searchParams.get("estatus")).toBe("ACTIVA");
    expect(urlListado.searchParams.get("limite")).toBe("50");
    expect(urlListado.searchParams.get("desplazamiento")).toBe("100");

    await expect(obtenerDetalleCuenta("9999999999")).rejects.toMatchObject({
      codigo: "CUENTA_NO_ENCONTRADA",
      estadoHttp: 404,
    });

    await listarMovimientosCuenta("6620318475", {
      desde: "2026-11-01",
      hasta: "2026-11-30",
      limite: 25,
      desplazamiento: 50,
    });
    const urlMovs = new URL(String(fetchMock.mock.calls[2]?.[0]), "http://localhost");
    expect(urlMovs.pathname).toBe("/api/cuentas/6620318475/movimientos");
    expect(urlMovs.searchParams.get("desde")).toBe("2026-11-01");
    expect(urlMovs.searchParams.get("hasta")).toBe("2026-11-30");
    expect(urlMovs.searchParams.get("limite")).toBe("25");
    expect(urlMovs.searchParams.get("desplazamiento")).toBe("50");

    await expect(listarMovimientosCuenta("6620318475", {})).rejects.toMatchObject({
      codigo: "SERVICIO_NO_DISPONIBLE",
      estadoHttp: 503,
    });
  });
});
