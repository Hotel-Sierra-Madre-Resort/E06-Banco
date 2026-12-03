import { onMounted, onScopeDispose, ref } from "vue";

import { consultarSalud } from "@/api/salud";

export type EstadoSaludServicio = "verificando" | "en_linea" | "degradado";

export function usarSalud() {
  const estadoSalud = ref<EstadoSaludServicio>("verificando");
  let controladorActivo: AbortController | null = null;

  async function verificarSalud(): Promise<void> {
    if (controladorActivo) {
      controladorActivo.abort();
    }

    const controlador = new AbortController();
    controladorActivo = controlador;
    estadoSalud.value = "verificando";

    try {
      await consultarSalud(controlador.signal);
      if (controladorActivo !== controlador) return;
      estadoSalud.value = "en_linea";
    } catch (causa) {
      if (causa instanceof DOMException && causa.name === "AbortError") {
        return;
      }
      if (controladorActivo !== controlador) return;
      estadoSalud.value = "degradado";
    }
  }

  onMounted(() => {
    void verificarSalud();
  });

  onScopeDispose(() => {
    if (controladorActivo) {
      controladorActivo.abort();
      controladorActivo = null;
    }
  });

  return {
    estadoSalud,
    verificarSalud,
  };
}
