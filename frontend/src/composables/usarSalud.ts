import { onMounted, onScopeDispose, ref } from "vue";

import { consultarSalud } from "@/api/salud";
import { ErrorServicio } from "@/api/transacciones";

export type EstadoSaludServicio = "verificando" | "en_linea" | "degradado";

export const ESTADOS_SALUD: Record<EstadoSaludServicio, { etiqueta: string; clasePunto: string }> = {
  en_linea: { etiqueta: "En línea", clasePunto: "bg-success" },
  degradado: { etiqueta: "Sin conexión", clasePunto: "bg-destructive" },
  verificando: { etiqueta: "Verificando…", clasePunto: "bg-muted-foreground animate-pulse" },
};

export function usarSalud() {
  const estadoSalud = ref<EstadoSaludServicio>("verificando");
  let controladorActivo: AbortController | null = null;

  async function verificarSalud(): Promise<void> {
    if (controladorActivo) {
      controladorActivo.abort();
    }

    const controlador = new AbortController();
    controladorActivo = controlador;

    try {
      await consultarSalud(controlador.signal);
      if (controladorActivo !== controlador) return;
      estadoSalud.value = "en_linea";
    } catch (causa) {
      if (causa instanceof DOMException && causa.name === "AbortError") {
        return;
      }
      if (controladorActivo !== controlador) return;
      // Un 429 viene del límite de tasa: el servicio sí responde, así que no se marca caído.
      if (causa instanceof ErrorServicio && causa.estadoHttp === 429) {
        if (estadoSalud.value === "verificando") estadoSalud.value = "en_linea";
        return;
      }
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
