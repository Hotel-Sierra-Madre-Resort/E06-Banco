import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope } from "vue";

import { usarPortapapeles } from "@/composables/usarPortapapeles";

function promesaControlada() {
  let resolver!: () => void;
  let rechazar!: (causa: unknown) => void;
  const promesa = new Promise<void>((resolve, reject) => {
    resolver = resolve;
    rechazar = reject;
  });
  return { promesa, resolver, rechazar };
}

function simularPortapapeles(writeText: (texto: string) => Promise<void>) {
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    configurable: true,
  });
}

function crearEnAlcance() {
  const alcance = effectScope();
  const api = alcance.run(() => usarPortapapeles(1500));
  if (!api) throw new Error("No se creó el composable");
  return { alcance, api };
}

describe("usarPortapapeles", () => {
  const descriptorOriginal = Object.getOwnPropertyDescriptor(navigator, "clipboard");

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    if (descriptorOriginal) {
      Object.defineProperty(navigator, "clipboard", descriptorOriginal);
    } else {
      Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("marca la clave copiada y la limpia al vencer el aviso", async () => {
    simularPortapapeles(vi.fn().mockResolvedValue(undefined));
    const { alcance, api } = crearEnAlcance();

    expect(await api.copiar("OP-2026-000101", "OP-2026-000101")).toBe(true);
    expect(api.copiado.value).toBe("OP-2026-000101");

    vi.advanceTimersByTime(1499);
    expect(api.copiado.value).toBe("OP-2026-000101");
    vi.advanceTimersByTime(1);
    expect(api.copiado.value).toBeNull();
    alcance.stop();
  });

  it("una segunda copia reemplaza a la primera y reinicia el plazo", async () => {
    simularPortapapeles(vi.fn().mockResolvedValue(undefined));
    const { alcance, api } = crearEnAlcance();

    await api.copiar("A", "A");
    vi.advanceTimersByTime(1000);
    await api.copiar("B", "B");
    expect(api.copiado.value).toBe("B");

    vi.advanceTimersByTime(1000);
    expect(api.copiado.value).toBe("B");
    vi.advanceTimersByTime(500);
    expect(api.copiado.value).toBeNull();
    alcance.stop();
  });

  it("si la copia falla devuelve false y avisa del fallo por un tiempo", async () => {
    simularPortapapeles(vi.fn().mockRejectedValue(new Error("denegado")));
    const { alcance, api } = crearEnAlcance();

    expect(await api.copiar("A", "A")).toBe(false);
    expect(api.copiado.value).toBeNull();
    expect(api.fallido.value).toBe("A");

    vi.advanceTimersByTime(1500);
    expect(api.fallido.value).toBeNull();
    alcance.stop();
  });

  it("ignora el resultado de una copia pendiente si se reinicia antes de que termine", async () => {
    const escritura = promesaControlada();
    simularPortapapeles(() => escritura.promesa);
    const { alcance, api } = crearEnAlcance();

    const copia = api.copiar("A", "A");
    api.reiniciar();
    escritura.resolver();
    await copia;

    expect(api.copiado.value).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    alcance.stop();
  });

  it("no deja temporizadores si el alcance se destruye con una copia pendiente", async () => {
    const escritura = promesaControlada();
    simularPortapapeles(() => escritura.promesa);
    const { alcance, api } = crearEnAlcance();

    const copia = api.copiar("A", "A");
    alcance.stop();
    escritura.rechazar(new Error("tarde"));
    await copia;

    expect(api.copiado.value).toBeNull();
    expect(api.fallido.value).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});
