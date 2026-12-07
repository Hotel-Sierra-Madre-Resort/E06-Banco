import { computed, onScopeDispose, ref } from "vue";

import { crearAjuste, type SolicitudAjuste } from "@/api/ajustes";
import { ErrorServicio, type DetalleTransaccion } from "@/api/transacciones";

export const CLAVE_VENTANILLA_STORAGE = "banco.ventanilla.clave";

function leerClaveAlmacenada(): string {
  try {
    return typeof sessionStorage !== "undefined"
      ? (sessionStorage.getItem(CLAVE_VENTANILLA_STORAGE) ?? "")
      : "";
  } catch {
    return "";
  }
}

function guardarClaveAlmacenada(clave: string): void {
  try {
    if (typeof sessionStorage === "undefined") return;
    if (clave) {
      sessionStorage.setItem(CLAVE_VENTANILLA_STORAGE, clave);
    } else {
      sessionStorage.removeItem(CLAVE_VENTANILLA_STORAGE);
    }
  } catch {
    // Si el almacenamiento de sesión no está disponible, se conserva solo en memoria.
  }
}

function mensajePorErrorServicio(causa: ErrorServicio): string {
  if (causa.estadoHttp === 401) {
    return "La clave de la ventanilla no es válida. Vuelve a ingresarla.";
  }
  if (causa.estadoHttp === 422) {
    return "Los datos del ajuste no son válidos. Revisa la cuenta, el importe y el concepto.";
  }
  if (causa.estadoHttp === 404) {
    return causa.message || "No existe una cuenta con el número indicado.";
  }
  if (causa.estadoHttp === 429) {
    return (
      causa.message ||
      "Demasiados intentos en poco tiempo. Espera un minuto antes de volver a intentar."
    );
  }
  return causa.message;
}

export function usarVentanilla() {
  const clave = ref(leerClaveAlmacenada());
  const enviando = ref(false);
  const resultado = ref<DetalleTransaccion | null>(null);
  const error = ref<string | null>(null);
  const errorEstadoHttp = ref<number | null>(null);

  let controladorActivo: AbortController | null = null;

  const autenticado = computed(() => clave.value.trim().length > 0);

  function guardarClave(nuevaClave: string): void {
    const limpia = nuevaClave.trim();
    clave.value = limpia;
    guardarClaveAlmacenada(limpia);
    error.value = null;
    errorEstadoHttp.value = null;
  }

  function cerrarVentanilla(): void {
    if (controladorActivo) {
      controladorActivo.abort();
      controladorActivo = null;
    }
    enviando.value = false;
    clave.value = "";
    guardarClaveAlmacenada("");
    resultado.value = null;
    error.value = null;
    errorEstadoHttp.value = null;
  }

  function limpiarResultado(): void {
    resultado.value = null;
    error.value = null;
    errorEstadoHttp.value = null;
  }

  async function enviarAjuste(solicitud: SolicitudAjuste): Promise<DetalleTransaccion | null> {
    if (enviando.value || !autenticado.value) return null;

    if (controladorActivo) {
      controladorActivo.abort();
    }
    const controlador = new AbortController();
    controladorActivo = controlador;

    enviando.value = true;
    error.value = null;
    errorEstadoHttp.value = null;

    try {
      const detalle = await crearAjuste(solicitud, clave.value, controlador.signal);
      if (controladorActivo !== controlador) return null;
      resultado.value = detalle;
      return detalle;
    } catch (causa) {
      if (causa instanceof DOMException && causa.name === "AbortError") {
        return null;
      }
      if (controladorActivo !== controlador) return null;

      if (causa instanceof ErrorServicio) {
        errorEstadoHttp.value = causa.estadoHttp;
        if (causa.estadoHttp === 401) {
          clave.value = "";
          guardarClaveAlmacenada("");
        }
        error.value = mensajePorErrorServicio(causa);
      } else {
        error.value = "No se pudo conectar con el servicio del Banco.";
      }
      return null;
    } finally {
      if (controladorActivo === controlador) {
        enviando.value = false;
      }
    }
  }

  onScopeDispose(() => {
    if (controladorActivo) {
      controladorActivo.abort();
      controladorActivo = null;
    }
  });

  return {
    autenticado,
    enviando,
    resultado,
    error,
    errorEstadoHttp,
    guardarClave,
    cerrarVentanilla,
    limpiarResultado,
    enviarAjuste,
  };
}
