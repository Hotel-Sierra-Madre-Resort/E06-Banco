import { onScopeDispose, ref } from "vue";

import { copiarAlPortapapeles } from "@/lib/csv";

export function usarPortapapeles(duracionMs = 1500) {
  const copiado = ref<string | null>(null);
  let temporizador: ReturnType<typeof setTimeout> | null = null;

  function cancelarTemporizador(): void {
    if (temporizador !== null) {
      clearTimeout(temporizador);
      temporizador = null;
    }
  }

  function reiniciar(): void {
    cancelarTemporizador();
    copiado.value = null;
  }

  async function copiar(texto: string, clave = "ok"): Promise<boolean> {
    try {
      await copiarAlPortapapeles(texto);
      copiado.value = clave;
      cancelarTemporizador();
      temporizador = setTimeout(() => {
        copiado.value = null;
        temporizador = null;
      }, duracionMs);
      return true;
    } catch {
      reiniciar();
      return false;
    }
  }

  onScopeDispose(() => {
    cancelarTemporizador();
  });

  return {
    copiado,
    copiar,
    reiniciar,
  };
}
