import { beforeEach, describe, expect, it, vi } from "vitest";

import { reiniciarTemaParaPruebas, usarTema } from "@/composables/usarTema";

function simularMatchMedia(coincideOscuro: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((consulta: string) => ({
      matches: consulta === "(prefers-color-scheme: dark)" ? coincideOscuro : false,
      media: consulta,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
}

describe("usarTema", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove("dark");
    simularMatchMedia(false);
    reiniciarTemaParaPruebas();
  });

  it("inicia en tema claro cuando no hay preferencia guardada ni modo oscuro del sistema", () => {
    const { tema, esOscuro } = usarTema();

    expect(tema.value).toBe("claro");
    expect(esOscuro.value).toBe(false);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("usa el tema guardado en localStorage antes que la preferencia del sistema", () => {
    localStorage.setItem("banco-tema", "oscuro");
    simularMatchMedia(false);
    reiniciarTemaParaPruebas();

    const { tema, esOscuro } = usarTema();

    expect(tema.value).toBe("oscuro");
    expect(esOscuro.value).toBe(true);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("recurre a prefers-color-scheme cuando no hay valor guardado", () => {
    simularMatchMedia(true);
    reiniciarTemaParaPruebas();

    const { tema } = usarTema();

    expect(tema.value).toBe("oscuro");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("alterna el tema, actualiza la clase .dark y persiste en localStorage", () => {
    const { tema, alternarTema } = usarTema();

    alternarTema();
    expect(tema.value).toBe("oscuro");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("banco-tema")).toBe("oscuro");

    alternarTema();
    expect(tema.value).toBe("claro");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(localStorage.getItem("banco-tema")).toBe("claro");
  });
});
