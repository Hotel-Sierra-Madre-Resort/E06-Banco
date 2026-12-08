import { afterEach, describe, expect, it, vi } from "vitest";

import { crearAjuste } from "@/api/ajustes";
import {
  listarCuentas,
  obtenerDetalleCuenta,
  listarMovimientosCuenta,
} from "@/api/cuentas";
import { listarMovimientos } from "@/api/movimientos";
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

  it("listarMovimientos serializa filtros, omite vacíos, pasa AbortSignal y propaga 422/503", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ total: 0, limite: 50, desplazamiento: 50, movimientos: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ total: 0, limite: 100, desplazamiento: 0, movimientos: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            detail: [
              {
                loc: ["query", "limite"],
                msg: "Input should be less than or equal to 500",
                type: "less_than_equal",
              },
            ],
          }),
          { status: 422, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "SERVICIO_NO_DISPONIBLE", mensaje: "Sin BD." }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      );

    const controlador = new AbortController();
    await listarMovimientos(
      {
        q: "  recarga ",
        numero_cuenta: "6620318475",
        tipo_movimiento: "DEPOSITO",
        tipo_operacion: "DEPOSITO",
        sistema_solicitante: "BCO",
        desde: "2026-12-01",
        hasta: "2026-12-06",
        limite: 50,
        desplazamiento: 50,
      },
      controlador.signal,
    );

    const url = new URL(String(fetchMock.mock.calls[0]?.[0]), "http://localhost");
    expect(url.pathname).toBe("/api/movimientos");
    expect(url.searchParams.get("q")).toBe("recarga");
    expect(url.searchParams.get("numero_cuenta")).toBe("6620318475");
    expect(url.searchParams.get("tipo_movimiento")).toBe("DEPOSITO");
    expect(url.searchParams.get("tipo_operacion")).toBe("DEPOSITO");
    expect(url.searchParams.get("sistema_solicitante")).toBe("BCO");
    expect(url.searchParams.get("desde")).toBe("2026-12-01");
    expect(url.searchParams.get("hasta")).toBe("2026-12-06");
    expect(url.searchParams.get("limite")).toBe("50");
    expect(url.searchParams.get("desplazamiento")).toBe("50");
    expect(fetchMock.mock.calls[0]?.[1]).toEqual({ signal: controlador.signal });

    await listarMovimientos({
      q: "   ",
      numero_cuenta: "",
      tipo_movimiento: "",
      tipo_operacion: "",
      sistema_solicitante: "",
      desde: "",
      hasta: "",
    });
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe(
      "/api/movimientos?limite=100&desplazamiento=0",
    );

    await expect(listarMovimientos({ limite: 999 })).rejects.toMatchObject({
      codigo: "ERROR_HTTP",
      estadoHttp: 422,
    });

    await expect(listarMovimientos()).rejects.toMatchObject({
      codigo: "SERVICIO_NO_DISPONIBLE",
      estadoHttp: 503,
    });
  });

  it("crearAjuste envía POST /api/ajustes con Bearer y propaga 401/404/422/429/503", async () => {
    const comprobante = {
      folio_operacion: "OP-2026-000501",
      folio_solicitud: "BCO-2026-000501",
      fecha_hora: "2026-12-07T12:00:00-07:00",
      tipo_operacion: "DEPOSITO",
      cuenta_origen: "7044102836",
      cuenta_destino: "7044102836",
      importe: 500,
      estatus: "APROBADA",
      codigo_rechazo: null,
      sistema_solicitante: "BCO",
      concepto: "Recarga de fondos",
      titular_origen: "Regina Castañeda Olvera",
      motivo_rechazo: null,
      fecha_hora_solicitud: "2026-12-07T12:00:00-07:00",
      movimientos: [
        {
          tipo_movimiento: "DEPOSITO",
          numero_cuenta: "7044102836",
          importe: 500,
          saldo_resultante: 50500,
        },
      ],
    };

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify(comprobante), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: "NO_AUTORIZADO", mensaje: "Clave inválida." }), {
          status: 401,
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
        new Response(
          JSON.stringify({
            detail: [
              {
                loc: ["body", "importe"],
                msg: "Input should be greater than 0",
                type: "greater_than",
              },
            ],
          }),
          {
            status: 422,
            headers: { "Content-Type": "application/json" },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: "DEMASIADAS_SOLICITUDES",
            mensaje: "Se superó el límite de solicitudes; espere un momento e intente de nuevo.",
          }),
          {
            status: 429,
            headers: { "Content-Type": "application/json" },
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: "VENTANILLA_DESHABILITADA", mensaje: "Sin clave." }),
          { status: 503, headers: { "Content-Type": "application/json" } },
        ),
      );

    const controlador = new AbortController();
    const respuesta = await crearAjuste(
      {
        numero_cuenta: "7044102836",
        tipo: "DEPOSITO",
        importe: 500,
        concepto: "Recarga de fondos",
      },
      "mi-clave-secreta-de-32-caracteres",
      controlador.signal,
    );

    expect(respuesta).toEqual(comprobante);
    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/ajustes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer mi-clave-secreta-de-32-caracteres",
      },
      body: JSON.stringify({
        numero_cuenta: "7044102836",
        tipo: "DEPOSITO",
        importe: 500,
        concepto: "Recarga de fondos",
      }),
      signal: controlador.signal,
    });

    for (const [codigo, status] of [
      ["NO_AUTORIZADO", 401],
      ["CUENTA_NO_ENCONTRADA", 404],
      ["ERROR_HTTP", 422],
      ["DEMASIADAS_SOLICITUDES", 429],
      ["VENTANILLA_DESHABILITADA", 503],
    ] as const) {
      await expect(
        crearAjuste(
          { numero_cuenta: "7044102836", tipo: "DEPOSITO", importe: 500, concepto: "Prueba" },
          "clave",
        ),
      ).rejects.toMatchObject({ codigo, estadoHttp: status });
    }
  });
});
