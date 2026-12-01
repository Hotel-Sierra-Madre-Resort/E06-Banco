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
        path: "/",
        name: "transacciones",
        meta: { titulo: "Transacciones" },
        component: { template: "<div data-testid='contenido'>Bitácora</div>" },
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

  it("muestra marca, ítem activo, enlaces de pie y breadcrumb", async () => {
    const router = crearRouterDePrueba();
    await router.push("/");
    await router.isReady();

    const wrapper = mount(MarcoAplicacion, {
      global: { plugins: [router] },
    });

    expect(wrapper.text()).toContain("Resort · Banco");
    expect(wrapper.text()).toContain("Transacciones");
    expect(wrapper.text()).toContain("Banco");

    const enlaceTransacciones = wrapper.find('a[href="/"]');
    expect(enlaceTransacciones.exists()).toBe(true);
    expect(enlaceTransacciones.attributes("aria-current")).toBe("page");

    const enlaceGuia = wrapper.find('a[href="/guia/"]');
    const enlaceDocs = wrapper.find('a[href="/docs"]');
    expect(enlaceGuia.exists()).toBe(true);
    expect(enlaceDocs.exists()).toBe(true);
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
