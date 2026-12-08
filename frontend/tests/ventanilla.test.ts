import { flushPromises, mount } from "@vue/test-utils";
import { effectScope } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import type { ResumenCuenta } from "@/api/cuentas";
import type { DetalleTransaccion } from "@/api/transacciones";
import { CLAVE_VENTANILLA_STORAGE, usarVentanilla } from "@/composables/usarVentanilla";
import VentanillaVista from "@/pages/VentanillaVista.vue";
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
        respuestaJson(
          {
            detail: [
              {
                loc: ["body", "importe"],
                msg: "Input should be greater than 0",
                type: "greater_than",
              },
            ],
          },
          422,
        ),
      )
      .mockResolvedValueOnce(
        respuestaJson(
          {
            error: "DEMASIADAS_SOLICITUDES",
            mensaje: "Se superó el límite de solicitudes; espere un momento e intente de nuevo.",
          },
          429,
        ),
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
    for (const [estadoEsperado, textoEsperado] of [
      [404, "No existe"],
      [422, "no son válidos"],
      [429, "límite"],
      [503, "Ventanilla deshabilitada"],
    ] as const) {
      await ventanilla.enviarAjuste({
        numero_cuenta: "7044102836",
        tipo: "DEPOSITO",
        importe: 100,
        concepto: "Prueba",
      });
      expect(ventanilla.errorEstadoHttp.value).toBe(estadoEsperado);
      expect(ventanilla.error.value).toContain(textoEsperado);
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

  it("restablece enviando al cerrar ventanilla con una petición en vuelo", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementationOnce(() => new Promise<Response>(() => {}))
      .mockResolvedValueOnce(respuestaJson(crearComprobanteAjuste(), 201));

    const ventanilla = crearVentanillaEnScope();
    ventanilla.guardarClave("clave-uno");

    void ventanilla.enviarAjuste({
      numero_cuenta: "7044102836",
      tipo: "DEPOSITO",
      importe: 100,
      concepto: "En vuelo",
    });
    expect(ventanilla.enviando.value).toBe(true);

    ventanilla.cerrarVentanilla();
    expect(ventanilla.enviando.value).toBe(false);

    ventanilla.guardarClave("clave-dos");
    const segundo = await ventanilla.enviarAjuste({
      numero_cuenta: "7044102836",
      tipo: "DEPOSITO",
      importe: 100,
      concepto: "Reintento",
    });
    expect(segundo?.estatus).toBe("APROBADA");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    ventanilla.detener();
  });
});

function crearCuentaEjemplo(sobreescritura: Partial<ResumenCuenta> = {}): ResumenCuenta {
  return {
    numero_cuenta: "7044102836",
    titular: "Regina Castañeda Olvera",
    tipo_cliente: "GENERAL",
    estatus: "ACTIVA",
    saldo: 50000,
    fecha_apertura: "2026-12-06",
    sistema: "RES",
    ultimo_movimiento: "2026-12-06T20:00:00-07:00",
    ...sobreescritura,
  };
}

async function montarVentanilla() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/ventanilla", name: "ventanilla", component: VentanillaVista },
      { path: "/cuentas/:numero", name: "estado-cuenta", component: { template: "<div />" } },
      { path: "/movimientos", name: "movimientos", component: { template: "<div />" } },
      { path: "/", name: "transacciones", component: { template: "<div />" } },
    ],
  });
  await router.push("/ventanilla");
  await router.isReady();
  const wrapper = mount(VentanillaVista, { global: { plugins: [router] } });
  await flushPromises();
  return { wrapper, router };
}

describe("VentanillaVista (/ventanilla)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
    localStorage.clear();
  });

  it("no muestra Solo lectura, pide la clave, la guarda en sessionStorage y permite cerrar ventanilla", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      if (String(url) === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      return respuestaJson({ total: 0, limite: 10, desplazamiento: 0, cuentas: [] });
    });

    const { wrapper, router } = await montarVentanilla();

    expect(wrapper.text()).not.toContain("Solo lectura");
    expect(wrapper.get('[data-testid="estado-salud"]').text()).toContain("En línea");
    expect(wrapper.find('[data-testid="input-clave-ventanilla"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="boton-cerrar-ventanilla"]').exists()).toBe(false);

    await wrapper.get('[data-testid="input-clave-ventanilla"]').setValue("clave-secreta-ventanilla");
    await wrapper.get('form[data-testid="form-clave-ventanilla"]').trigger("submit");
    await flushPromises();

    expect(sessionStorage.getItem(CLAVE_VENTANILLA_STORAGE)).toBe("clave-secreta-ventanilla");
    expect(localStorage.length).toBe(0);
    expect(router.currentRoute.value.fullPath).toBe("/ventanilla");
    expect(wrapper.find('[data-testid="boton-cerrar-ventanilla"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="input-buscar-cuenta"]').exists()).toBe(true);

    await wrapper.get('[data-testid="boton-cerrar-ventanilla"]').trigger("click");
    await flushPromises();

    expect(sessionStorage.getItem(CLAVE_VENTANILLA_STORAGE)).toBeNull();
    expect(wrapper.find('[data-testid="input-clave-ventanilla"]').exists()).toBe(true);
  });

  it("busca cuenta, calcula saldo esperado en depósito y retiro, bloquea botón al enviar y muestra comprobante", async () => {
    sessionStorage.setItem(CLAVE_VENTANILLA_STORAGE, "clave-secreta-ventanilla");
    let resolverAjuste!: (res: Response) => void;

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      const ruta = String(url);
      if (ruta === "/api/salud") return Promise.resolve(respuestaJson({ estatus: "ok", base_de_datos: "ok" }));
      if (ruta.startsWith("/api/cuentas")) {
        return Promise.resolve(
          respuestaJson({
            total: 1,
            limite: 10,
            desplazamiento: 0,
            cuentas: [crearCuentaEjemplo()],
          }),
        );
      }
      if (ruta === "/api/ajustes") {
        return new Promise<Response>((resolve) => {
          resolverAjuste = resolve;
        });
      }
      return Promise.resolve(respuestaJson({}, 404));
    });

    const { wrapper } = await montarVentanilla();

    await wrapper.get('[data-testid="input-buscar-cuenta"]').setValue("Regina");
    await vi.advanceTimersByTimeAsync(320);
    await flushPromises();

    expect(
      fetchMock.mock.calls.some((c) => String(c[0]).startsWith("/api/cuentas?q=Regina")),
    ).toBe(true);

    const opcionCuenta = wrapper.get('[data-testid="opcion-cuenta-7044102836"]');
    expect(opcionCuenta.text()).toContain("Regina Castañeda Olvera");
    expect(opcionCuenta.text()).toContain("Activa");
    expect(opcionCuenta.text()).toContain("$50,000.00");

    await opcionCuenta.trigger("click");
    expect(wrapper.get('[data-testid="cuenta-seleccionada"]').text()).toContain("7044102836");

    await wrapper.get('[data-testid="tipo-retiro"]').trigger("click");
    await wrapper.get('[data-testid="input-importe"]').setValue("250.25");
    await wrapper.get('[data-testid="input-concepto"]').setValue("Ajuste de prueba retiro");
    await wrapper.get('[data-testid="boton-revisar-ajuste"]').trigger("click");

    const panel = wrapper.get('[data-testid="panel-confirmacion"]');
    expect(panel.text()).toContain("7044102836");
    expect(panel.text()).toContain("Regina Castañeda Olvera");
    expect(panel.text()).toContain("Retiro");
    expect(panel.text()).toContain("$250.25");
    expect(panel.text()).toContain("$49,749.75");

    // Cambia a depósito y verifica suma exacta en centavos
    await wrapper.get('[data-testid="boton-editar-ajuste"]').trigger("click");
    await wrapper.get('[data-testid="tipo-deposito"]').trigger("click");
    await wrapper.get('[data-testid="input-importe"]').setValue("500");
    await wrapper.get('[data-testid="input-concepto"]').setValue("Recarga de prueba");
    await wrapper.get('[data-testid="boton-revisar-ajuste"]').trigger("click");

    expect(wrapper.get('[data-testid="panel-confirmacion"]').text()).toContain("$50,500.00");

    const btnConfirmar = wrapper.get('[data-testid="boton-confirmar-ajuste"]');
    await btnConfirmar.trigger("click");
    expect(btnConfirmar.attributes("disabled")).toBeDefined();

    resolverAjuste(respuestaJson(crearComprobanteAjuste(), 201));
    await flushPromises();

    const comprobante = wrapper.get('[data-testid="comprobante-ajuste"]');
    expect(comprobante.text()).toContain("OP-2026-000501");
    expect(comprobante.text()).toContain("BCO-2026-000501");
    expect(comprobante.text()).toContain("$50,500.00");
    expect(comprobante.find('a[href="/cuentas/7044102836"]').exists()).toBe(true);
    expect(comprobante.find('a[href="/movimientos?q=OP-2026-000501"]').exists()).toBe(true);

    await wrapper.get('[data-testid="boton-nuevo-ajuste"]').trigger("click");
    expect(wrapper.get('[data-testid="cuenta-seleccionada"]').text()).toContain("$50,500.00");
  });

  it("muestra rechazos R01/R03 y maneja 401, 404, 422, 429 y 503", async () => {
    sessionStorage.setItem(CLAVE_VENTANILLA_STORAGE, "clave-secreta-ventanilla");

    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const ruta = String(url);
      if (ruta === "/api/salud") return respuestaJson({ estatus: "ok", base_de_datos: "ok" });
      if (ruta.startsWith("/api/cuentas")) {
        return respuestaJson({
          total: 1,
          limite: 10,
          desplazamiento: 0,
          cuentas: [crearCuentaEjemplo({ estatus: "INACTIVA", saldo: 100 })],
        });
      }
      return respuestaJson({}, 500);
    });

    const { wrapper } = await montarVentanilla();

    await wrapper.get('[data-testid="input-buscar-cuenta"]').setValue("7044102836");
    await vi.advanceTimersByTimeAsync(320);
    await flushPromises();
    await wrapper.get('[data-testid="opcion-cuenta-7044102836"]').trigger("click");

    await wrapper.get('[data-testid="tipo-retiro"]').trigger("click");
    await wrapper.get('[data-testid="input-importe"]').setValue("500");
    await wrapper.get('[data-testid="input-concepto"]').setValue("Prueba rechazo");

    // R01 y R03
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      respuestaJson(
        crearComprobanteAjuste({
          estatus: "RECHAZADA",
          codigo_rechazo: "R01",
          motivo_rechazo: "Cuenta inexistente o inactiva",
          movimientos: [],
        }),
        201,
      ),
    );
    await wrapper.get('[data-testid="boton-revisar-ajuste"]').trigger("click");
    await wrapper.get('[data-testid="boton-confirmar-ajuste"]').trigger("click");
    await flushPromises();
    expect(wrapper.get('[data-testid="comprobante-ajuste"]').text()).toContain("R01");
    expect(wrapper.get('[data-testid="comprobante-ajuste"]').text()).toContain(
      "Cuenta inexistente o inactiva",
    );

    await wrapper.get('[data-testid="boton-nuevo-ajuste"]').trigger("click");
    await wrapper.get('[data-testid="input-importe"]').setValue("500");
    await wrapper.get('[data-testid="input-concepto"]').setValue("Prueba rechazo R03");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      respuestaJson(
        crearComprobanteAjuste({
          estatus: "RECHAZADA",
          codigo_rechazo: "R03",
          motivo_rechazo: "Fondos insuficientes en la cuenta",
          movimientos: [],
        }),
        201,
      ),
    );
    await wrapper.get('[data-testid="boton-revisar-ajuste"]').trigger("click");
    await wrapper.get('[data-testid="boton-confirmar-ajuste"]').trigger("click");
    await flushPromises();
    expect(wrapper.get('[data-testid="comprobante-ajuste"]').text()).toContain("R03");
    expect(wrapper.get('[data-testid="comprobante-ajuste"]').text()).toContain(
      "Fondos insuficientes en la cuenta",
    );

    await wrapper.get('[data-testid="boton-nuevo-ajuste"]').trigger("click");
    await wrapper.get('[data-testid="input-importe"]').setValue("500");
    await wrapper.get('[data-testid="input-concepto"]').setValue("Prueba errores HTTP");
    await wrapper.get('[data-testid="boton-revisar-ajuste"]').trigger("click");

    // 404, 422, 429, 503
    for (const [status, cuerpoError, textoEsperado] of [
      [404, { error: "CUENTA_NO_ENCONTRADA", mensaje: "No existe la cuenta." }, "No existe"],
      [
        422,
        {
          detail: [
            {
              loc: ["body", "importe"],
              msg: "Input should be greater than 0",
              type: "greater_than",
            },
          ],
        },
        "no son válidos",
      ],
      [
        429,
        {
          error: "DEMASIADAS_SOLICITUDES",
          mensaje: "Se superó el límite de solicitudes; espere un momento e intente de nuevo.",
        },
        "límite",
      ],
      [
        503,
        { error: "VENTANILLA_DESHABILITADA", mensaje: "Ventanilla deshabilitada." },
        "Ventanilla deshabilitada",
      ],
    ] as const) {
      vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(respuestaJson(cuerpoError, status));
      await wrapper.get('[data-testid="boton-confirmar-ajuste"]').trigger("click");
      await flushPromises();
      expect(wrapper.get('[data-testid="error-ventanilla"]').text()).toContain(textoEsperado);
      expect(wrapper.find('[data-testid="input-clave-ventanilla"]').exists()).toBe(false);
    }

    // 401 borra clave y vuelve a pedirla
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      respuestaJson({ error: "NO_AUTORIZADO", mensaje: "Clave inválida." }, 401),
    );
    await wrapper.get('[data-testid="boton-confirmar-ajuste"]').trigger("click");
    await flushPromises();
    expect(sessionStorage.getItem(CLAVE_VENTANILLA_STORAGE)).toBeNull();
    expect(wrapper.find('[data-testid="input-clave-ventanilla"]').exists()).toBe(true);
    expect(wrapper.get('[data-testid="error-ventanilla"]').text()).toContain("clave");
  });

  it("limpia buscando al vaciar la búsqueda en vuelo, valida importe inline, no muestra saldo negativo y reinicia borrador al cerrar", async () => {
    sessionStorage.setItem(CLAVE_VENTANILLA_STORAGE, "clave-secreta-ventanilla");

    vi.spyOn(globalThis, "fetch").mockImplementation((url) => {
      const ruta = String(url);
      if (ruta === "/api/salud") return Promise.resolve(respuestaJson({ estatus: "ok", base_de_datos: "ok" }));
      if (ruta.startsWith("/api/cuentas?q=pendiente")) {
        return new Promise<Response>(() => {});
      }
      if (ruta.startsWith("/api/cuentas")) {
        return Promise.resolve(
          respuestaJson({
            total: 2,
            limite: 10,
            desplazamiento: 0,
            cuentas: [
              crearCuentaEjemplo({ numero_cuenta: "7044102836", saldo: 100, estatus: "ACTIVA" }),
              crearCuentaEjemplo({ numero_cuenta: "3514126810", saldo: 5000, estatus: "INACTIVA" }),
            ],
          }),
        );
      }
      return Promise.resolve(respuestaJson({}, 500));
    });

    const { wrapper } = await montarVentanilla();

    // Vaciar búsqueda mientras está en vuelo quita "Buscando cuentas…"
    await wrapper.get('[data-testid="input-buscar-cuenta"]').setValue("pendiente");
    await vi.advanceTimersByTimeAsync(320);
    expect(wrapper.text()).toContain("Buscando cuentas…");

    await wrapper.get('[data-testid="input-buscar-cuenta"]').setValue("");
    await flushPromises();
    expect(wrapper.text()).not.toContain("Buscando cuentas…");

    // Carga cuentas y selecciona la activa con saldo $100.00
    await wrapper.get('[data-testid="input-buscar-cuenta"]').setValue("Regina");
    await vi.advanceTimersByTimeAsync(320);
    await flushPromises();
    await wrapper.get('[data-testid="opcion-cuenta-7044102836"]').trigger("click");

    // Importe inválido muestra error inline y bloquea revisar
    await wrapper.get('[data-testid="input-concepto"]').setValue("Prueba");
    await wrapper.get('[data-testid="input-importe"]').setValue("12.345");
    expect(wrapper.get('[data-testid="error-importe"]').text()).toContain("máximo 2 decimales");
    expect(wrapper.get('[data-testid="boton-revisar-ajuste"]').attributes("disabled")).toBeDefined();

    // Retiro mayor al saldo no muestra saldo negativo en confirmación
    await wrapper.get('[data-testid="tipo-retiro"]').trigger("click");
    await wrapper.get('[data-testid="input-importe"]').setValue("500");
    expect(wrapper.find('[data-testid="error-importe"]').exists()).toBe(false);
    await wrapper.get('[data-testid="boton-revisar-ajuste"]').trigger("click");
    const panelFondos = wrapper.get('[data-testid="panel-confirmacion"]').text();
    expect(panelFondos).toContain("Sin cambios (fondos insuficientes)");
    expect(panelFondos).not.toContain("-$400.00");

    // Cuenta inactiva muestra "Sin cambios (cuenta inactiva)"
    await wrapper.get('[data-testid="boton-editar-ajuste"]').trigger("click");
    await wrapper.get('[data-testid="boton-cambiar-cuenta"]').trigger("click");
    await wrapper.get('[data-testid="input-buscar-cuenta"]').setValue("3514126810");
    await vi.advanceTimersByTimeAsync(320);
    await flushPromises();
    await wrapper.get('[data-testid="opcion-cuenta-3514126810"]').trigger("click");
    await wrapper.get('[data-testid="tipo-deposito"]').trigger("click");
    await wrapper.get('[data-testid="input-importe"]').setValue("500");
    await wrapper.get('[data-testid="input-concepto"]').setValue("Prueba inactiva");
    await wrapper.get('[data-testid="boton-revisar-ajuste"]').trigger("click");
    expect(wrapper.get('[data-testid="panel-confirmacion"]').text()).toContain(
      "Sin cambios (cuenta inactiva)",
    );

    // Cerrar ventanilla limpia borrador para el siguiente operador
    await wrapper.get('[data-testid="boton-cerrar-ventanilla"]').trigger("click");
    await wrapper.get('[data-testid="input-clave-ventanilla"]').setValue("otra-clave");
    await wrapper.get('form[data-testid="form-clave-ventanilla"]').trigger("submit");
    await flushPromises();
    expect(wrapper.find('[data-testid="cuenta-seleccionada"]').exists()).toBe(false);
    expect((wrapper.get('[data-testid="input-importe"]').element as HTMLInputElement).value).toBe("");
    expect((wrapper.get('[data-testid="input-concepto"]').element as HTMLInputElement).value).toBe("");
  });
});
