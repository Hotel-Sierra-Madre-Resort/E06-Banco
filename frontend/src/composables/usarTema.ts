import { computed, ref } from "vue";

export type Tema = "claro" | "oscuro";

const CLAVE_TEMA = "banco-tema";
const tema = ref<Tema>("claro");
let inicializado = false;

function leerTemaInicial(): Tema {
  if (typeof window === "undefined") {
    return "claro";
  }
  try {
    const guardado = window.localStorage.getItem(CLAVE_TEMA);
    if (guardado === "claro" || guardado === "oscuro") {
      return guardado;
    }
  } catch {
    // Si localStorage no está disponible, se usa la preferencia del sistema.
  }
  if (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  ) {
    return "oscuro";
  }
  return "claro";
}

function aplicarTema(valor: Tema): void {
  tema.value = valor;
  if (typeof document !== "undefined") {
    document.documentElement.classList.toggle("dark", valor === "oscuro");
  }
}

export function usarTema() {
  if (!inicializado) {
    aplicarTema(leerTemaInicial());
    inicializado = true;
  }

  const esOscuro = computed(() => tema.value === "oscuro");

  function alternarTema(): void {
    const siguiente: Tema = tema.value === "oscuro" ? "claro" : "oscuro";
    aplicarTema(siguiente);
    try {
      window.localStorage.setItem(CLAVE_TEMA, siguiente);
    } catch {
      // Ignora entornos sin almacenamiento persistente.
    }
  }

  return {
    tema,
    esOscuro,
    alternarTema,
  };
}

export function reiniciarTemaParaPruebas(): void {
  inicializado = false;
  tema.value = "claro";
}
