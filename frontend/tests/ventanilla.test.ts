import { effectScope } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DetalleTransaccion } from "@/api/transacciones";
import { CLAVE_VENTANILLA_STORAGE, usarVentanilla } from "@/composables/usarVentanilla";
import { respuestaJson } from "./helpers/bitacora";

function crearComprobanteAjuste(
  sobreescritura: Partial<DetalleTransaccion> = {},
): DetalleTransaccion {
  return {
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
    ...sobreescritura,
  };
}

function crearVentanillaEnScope() {
  const scope = effectScope();
  const api = scope.run(() => usarVentanilla())!;
  return { ...api, detener: () => scope.stop() };
}

describe("usarVentanilla (composable)", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it("guarda la clave solo en sessionStorage, la restaura al reiniciar y la borra al cerrar", () => {
    const primera = crearVentanillaEnScope();
    expect(primera.autenticado.value).toBe(false);

    primera.guardarClave("clave-segura-de-al-menos-32-caracteres");
    expect(primera.autenticado.value).toBe(true);
    expect(sessionStorage.getItem(CLAVE_VENTANILLA_STORAGE)).toBe(
      "clave-segura-de-al-menos-32-caracteres",
    );
    expect(localStorage.length).toBe(0);
    primera.detener();

    const segunda = crearVentanillaEnScope();
    expect(segunda.autenticado.value).toBe(true);

    segunda.cerrarVentanilla();
    expect(segunda.autenticado.value).toBe(false);
    expect(sessionStorage.getItem(CLAVE_VENTANILLA_STORAGE)).toBeNull();
    segunda.detener();
  });

  it("procesa 201 APROBADA y 201 RECHAZADA (R01/R03)", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(respuestaJson(crearComprobanteAjuste(), 201))
      .mockResolvedValueOnce(
        respuestaJson(
          crearComprobanteAjuste({
            estatus: "RECHAZADA",
            codigo_rechazo: "R03",
            motivo_rechazo: "Fondos insuficientes",
            movimientos: [],
          }),
          201,
        ),
      );

    const ventanilla = crearVentanillaEnScope();
    ventanilla.guardarClave("clave-segura-de-al-menos-32-caracteres");

    const aprobada = await ventanilla.enviarAjuste({
      numero_cuenta: "7044102836",
      tipo: "DEPOSITO",
      importe: 500,
      concepto: "Recarga",
    });
    expect(aprobada?.estatus).toBe("APROBADA");
    expect(ventanilla.resultado.value?.folio_operacion).toBe("OP-2026-000501");
    expect(ventanilla.error.value).toBeNull();

    const rechazada = await ventanilla.enviarAjuste({
      numero_cuenta: "7044102836",
      tipo: "RETIRO",
      importe: 999999,
      concepto: "Retiro",
    });
    expect(rechazada?.codigo_rechazo).toBe("R03");
    expect(ventanilla.error.value).toBeNull();
    ventanilla.detener();
  });

  it("borra la clave de sessionStorage ante 401 y mapea 404, 422, 429, 503 y error de red", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        respuestaJson({ error: "NO_AUTORIZADO", mensaje: "Clave inválida." }, 401),
      )
      .mockResolvedValueOnce(
        respuestaJson({ error: "CUENTA_NO_ENCONTRADA", mensaje: "No existe." }, 404),
      )
      .mockResolvedValueOnce(
        respuestaJson({ error: "SOLICITUD_INVALIDA", mensaje: "Importe inválido." }, 422),
      )
      .mockResolvedValueOnce(
        respuestaJson({ error: "LIMITE_EXCEDIDO", mensaje: "Demasiados intentos." }, 429),
      )
      .mockResolvedValueOnce(
        respuestaJson(
          { error: "VENTANILLA_DESHABILITADA", mensaje: "Ventanilla deshabilitada." },
          503,
        ),
      )
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));

    const ventanilla = crearVentanillaEnScope();
    ventanilla.guardarClave("clave-erronea");

    await ventanilla.enviarAjuste({
      numero_cuenta: "7044102836",
      tipo: "DEPOSITO",
      importe: 100,
      concepto: "Prueba",
    });
    expect(ventanilla.autenticado.value).toBe(false);
    expect(sessionStorage.getItem(CLAVE_VENTANILLA_STORAGE)).toBeNull();
    expect(ventanilla.errorEstadoHttp.value).toBe(401);
    expect(ventanilla.error.value).toContain("clave");

    ventanilla.guardarClave("clave-valida");
    for (const estadoEsperado of [404, 422, 429, 503] as const) {
      await ventanilla.enviarAjuste({
        numero_cuenta: "7044102836",
        tipo: "DEPOSITO",
        importe: 100,
        concepto: "Prueba",
      });
      expect(ventanilla.errorEstadoHttp.value).toBe(estadoEsperado);
      expect(ventanilla.error.value).toBeTruthy();
      expect(ventanilla.autenticado.value).toBe(true);
    }

    await ventanilla.enviarAjuste({
      numero_cuenta: "7044102836",
      tipo: "DEPOSITO",
      importe: 100,
      concepto: "Prueba",
    });
    expect(ventanilla.error.value).toContain("conectar");
    ventanilla.detener();
  });

  it("evita doble envío concurrente mientras una petición está en curso", async () => {
    let resolver!: (res: Response) => void;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolver = resolve;
        }),
    );

    const ventanilla = crearVentanillaEnScope();
    ventanilla.guardarClave("clave-valida");

    const primera = ventanilla.enviarAjuste({
      numero_cuenta: "7044102836",
      tipo: "DEPOSITO",
      importe: 100,
      concepto: "Uno",
    });
    expect(ventanilla.enviando.value).toBe(true);

    const segunda = await ventanilla.enviarAjuste({
      numero_cuenta: "7044102836",
      tipo: "DEPOSITO",
      importe: 100,
      concepto: "Dos",
    });
    expect(segunda).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolver(respuestaJson(crearComprobanteAjuste(), 201));
    await primera;
    expect(ventanilla.enviando.value).toBe(false);
    ventanilla.detener();
  });
});
