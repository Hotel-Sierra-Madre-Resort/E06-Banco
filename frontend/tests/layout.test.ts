import { mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import MarcoAplicacion from "@/components/layout/MarcoAplicacion.vue";
import { reiniciarTemaParaPruebas } from "@/composables/usarTema";

function crearRouterDePrueba() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: "/panel",
        name: "panel",
        meta: { titulo: "Panel" },
        component: { template: "<div data-testid='contenido'>Panel</div>" },
      },
      {
        path: "/",
        name: "transacciones",
        meta: { titulo: "Transacciones" },
        component: { template: "<div data-testid='contenido'>Bitácora</div>" },
      },
      {
        path: "/movimientos",
        name: "movimientos",
        meta: { titulo: "Movimientos" },
        component: { template: "<div data-testid='contenido'>Movimientos</div>" },
      },
      {
        path: "/cuentas",
        name: "cuentas",
        meta: { titulo: "Cuentas" },
        component: { template: "<div data-testid='contenido'>Cuentas</div>" },
      },
      {
        path: "/cuentas/:numero",
        name: "estado-cuenta",
        meta: { titulo: "Estado de cuenta", seccion: "Cuentas" },
        component: { template: "<div data-testid='contenido'>Estado de cuenta</div>" },
      },
      {
        path: "/ventanilla",
        name: "ventanilla",
        meta: { titulo: "Ventanilla" },
        component: { template: "<div data-testid='contenido'>Ventanilla</div>" },
      },
    ],
  });
}

describe("MarcoAplicacion (layout Concierge)", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove("dark");
    reiniciarTemaParaPruebas();
  });

  it("muestra marca, grupo Monitoreo con Panel/Transacciones/Cuentas, enlaces de pie y breadcrumb", async () => {
    const router = crearRouterDePrueba();
    await router.push("/");
    await router.isReady();

    const wrapper = mount(MarcoAplicacion, {
      global: { plugins: [router] },
    });

    expect(wrapper.text()).toContain("Resort · Banco");
    expect(wrapper.text()).toContain("Monitoreo");
    expect(wrapper.text()).toContain("Operación");
    expect(wrapper.text()).toContain("Panel");
    expect(wrapper.text()).toContain("Transacciones");
    expect(wrapper.text()).toContain("Movimientos");
    expect(wrapper.text()).toContain("Cuentas");
    expect(wrapper.text()).toContain("Ventanilla");
    expect(wrapper.text()).toContain("Banco");

    const enlacePanel = wrapper.find('a[href="/panel"]');
    const enlaceTransacciones = wrapper.find('a[href="/"]');
    const enlaceMovimientos = wrapper.find('a[href="/movimientos"]');
    const enlaceCuentas = wrapper.find('a[href="/cuentas"]');
    const enlaceVentanilla = wrapper.find('a[href="/ventanilla"]');
    expect(enlacePanel.exists()).toBe(true);
    expect(enlaceTransacciones.exists()).toBe(true);
    expect(enlaceMovimientos.exists()).toBe(true);
    expect(enlaceCuentas.exists()).toBe(true);
    expect(enlaceVentanilla.exists()).toBe(true);
    expect(enlaceTransacciones.attributes("aria-current")).toBe("page");
    expect(enlacePanel.attributes("aria-current")).toBeUndefined();
    expect(enlaceMovimientos.attributes("aria-current")).toBeUndefined();
    expect(enlaceCuentas.attributes("aria-current")).toBeUndefined();
    expect(enlaceVentanilla.attributes("aria-current")).toBeUndefined();

    const enlaceGuia = wrapper.find('a[href="/guia/"]');
    const enlaceDocs = wrapper.find('a[href="/docs"]');
    expect(enlaceGuia.exists()).toBe(true);
    expect(enlaceDocs.exists()).toBe(true);

    await router.push("/panel");
    expect(wrapper.find('a[href="/panel"]').attributes("aria-current")).toBe("page");
    expect(wrapper.get('nav[aria-label="Ubicación"]').text()).toContain("Panel");

    await router.push("/movimientos");
    expect(wrapper.find('a[href="/movimientos"]').attributes("aria-current")).toBe("page");
    expect(wrapper.get('nav[aria-label="Ubicación"]').text()).toContain("Movimientos");
  });

  it("mantiene activo Cuentas y muestra breadcrumb Banco / Cuentas / :numero en estado de cuenta", async () => {
    const router = crearRouterDePrueba();
    await router.push("/cuentas/6620318475");
    await router.isReady();

    const wrapper = mount(MarcoAplicacion, {
      global: { plugins: [router] },
    });

    expect(wrapper.find('a[href="/cuentas"]').attributes("aria-current")).toBe("page");
    const breadcrumb = wrapper.get('nav[aria-label="Ubicación"]');
    expect(breadcrumb.text()).toContain("Banco");
    expect(breadcrumb.text()).toContain("Cuentas");
    expect(breadcrumb.text()).toContain("6620318475");
    expect(breadcrumb.find('a[href="/cuentas"]').exists()).toBe(true);
  });

  it("cambia el tema al pulsar el botón del topbar", async () => {
    const router = crearRouterDePrueba();
    await router.push("/");
    await router.isReady();

    const wrapper = mount(MarcoAplicacion, {
      global: { plugins: [router] },
    });

    const botonTema = wrapper.get('button[data-testid="boton-tema"]');
    expect(botonTema.attributes("aria-label")).toBe("Cambiar a tema oscuro");

    await botonTema.trigger("click");

    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(botonTema.attributes("aria-label")).toBe("Cambiar a tema claro");
  });

  it("abre y cierra el menú lateral en móvil", async () => {
    const router = crearRouterDePrueba();
    await router.push("/");
    await router.isReady();

    const wrapper = mount(MarcoAplicacion, {
      global: { plugins: [router] },
    });

    const botonMenu = wrapper.get('button[data-testid="boton-menu-movil"]');
    expect(botonMenu.attributes("aria-expanded")).toBe("false");

    await botonMenu.trigger("click");
    expect(botonMenu.attributes("aria-expanded")).toBe("true");
    expect(wrapper.find('[data-testid="fondo-menu-movil"]').exists()).toBe(true);

    await wrapper.get('[data-testid="fondo-menu-movil"]').trigger("click");
    expect(botonMenu.attributes("aria-expanded")).toBe("false");
  });
});
