import { onScopeDispose, ref } from "vue";

import { copiarAlPortapapeles } from "@/lib/csv";

export function usarPortapapeles(duracionMs = 1500) {
  const copiado = ref<string | null>(null);
  const fallido = ref<string | null>(null);
  let temporizador: ReturnType<typeof setTimeout> | null = null;
  let generacion = 0;

  function cancelarTemporizador(): void {
    if (temporizador !== null) {
      clearTimeout(temporizador);
      temporizador = null;
    }
  }

  function reiniciar(): void {
    generacion += 1;
    cancelarTemporizador();
    copiado.value = null;
    fallido.value = null;
  }

  function mostrarPorUnTiempo(destino: typeof copiado, clave: string): void {
    destino.value = clave;
    temporizador = setTimeout(() => {
      destino.value = null;
      temporizador = null;
    }, duracionMs);
  }

  async function copiar(texto: string, clave = "ok"): Promise<boolean> {
    reiniciar();
    const generacionDeEstaCopia = generacion;
    let exito = true;
    try {
      await copiarAlPortapapeles(texto);
    } catch {
      exito = false;
    }
    // Un reinicio durante la espera (otro folio, cierre del modal o desmontaje) invalida el aviso.
    if (generacionDeEstaCopia === generacion) {
      mostrarPorUnTiempo(exito ? copiado : fallido, clave);
    }
    return exito;
  }

  onScopeDispose(reiniciar);

  return {
    copiado,
    fallido,
    copiar,
    reiniciar,
  };
}
