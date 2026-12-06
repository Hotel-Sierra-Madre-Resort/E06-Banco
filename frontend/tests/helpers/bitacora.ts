import { mount } from "@vue/test-utils";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import type { ListadoTransacciones, ResumenTransaccion } from "@/api/transacciones";
import BitacoraVista from "@/pages/BitacoraVista.vue";

export function crearTransaccion(
  sobreescritura: Partial<ResumenTransaccion> = {},
): ResumenTransaccion {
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

export function respuestaJson(cuerpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function listadoDeUno(
  transaccion: ResumenTransaccion = crearTransaccion(),
): ListadoTransacciones {
  return { total: 1, limite: 100, desplazamiento: 0, transacciones: [transaccion] };
}

export function simularApi(listado: ListadoTransacciones = listadoDeUno()) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const ruta = String(url);
    if (ruta === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
    if (ruta.startsWith("/api/transacciones/")) {
      return respuestaJson({ error: "TRANSACCION_NO_ENCONTRADA", mensaje: "No existe." }, 404);
    }
    return respuestaJson(listado);
  });
}

export function llamadasSalud(fetchMock: { mock: { calls: unknown[][] } }): number {
  return fetchMock.mock.calls.filter((call) => String(call[0]) === "/api/salud").length;
}

export function llamadasTransacciones(fetchMock: { mock: { calls: unknown[][] } }): string[] {
  return fetchMock.mock.calls
    .map((call: unknown[]) => String(call[0]))
    .filter((url: string) => url.startsWith("/api/transacciones"));
}

export function usarEntornoBitacora(alLimpiar?: () => void) {
  let wrapperActivo: { unmount: () => void } | null = null;
  const descriptorClipboardOriginal = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  const descriptorVisibilityOriginal = Object.getOwnPropertyDescriptor(
    document,
    "visibilityState",
  );

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    wrapperActivo?.unmount();
    wrapperActivo = null;
    alLimpiar?.();
    expect(document.body.style.overflow).toBe("");
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (descriptorClipboardOriginal) {
      Object.defineProperty(navigator, "clipboard", descriptorClipboardOriginal);
    } else {
      Reflect.deleteProperty(navigator, "clipboard");
    }
    if (descriptorVisibilityOriginal) {
      Object.defineProperty(document, "visibilityState", descriptorVisibilityOriginal);
    } else {
      Reflect.deleteProperty(document, "visibilityState");
    }
  });

  async function montarConRuta(rutaInicial = "/") {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: "/", name: "transacciones", component: BitacoraVista }],
    });
    await router.push(rutaInicial);
    await router.isReady();
    const wrapper = mount(BitacoraVista, { global: { plugins: [router] } });
    wrapperActivo = wrapper;
    return { wrapper, router };
  }

  function desmontarActual(): void {
    wrapperActivo?.unmount();
    wrapperActivo = null;
  }

  return { montarConRuta, desmontarActual };
}
