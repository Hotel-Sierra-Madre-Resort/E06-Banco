import { computed, onMounted, onScopeDispose, reactive, ref } from "vue";

import {
  ErrorServicio,
  listarTransacciones,
  type Estatus,
  type ResumenTransaccion,
  type SistemaSolicitante,
  type TipoOperacion,
} from "@/api/transacciones";

export interface EstadoFiltrosBitacora {
  q: string;
  estatus: Estatus | "";
  tipo_operacion: TipoOperacion | "";
  sistema_solicitante: SistemaSolicitante | "";
}

export const LIMITE_POR_PAGINA = 100;
const DEBOUNCE_BUSQUEDA_MS = 300;

export function usarTransacciones() {
  const filtros = reactive<EstadoFiltrosBitacora>({
    q: "",
    estatus: "",
    tipo_operacion: "",
    sistema_solicitante: "",
  });

  const desplazamiento = ref(0);
  const transacciones = ref<ResumenTransaccion[]>([]);
  const total = ref(0);
  const cargando = ref(false);
  const error = ref<string | null>(null);

  let controladorActivo: AbortController | null = null;
  let temporizadorBusqueda: ReturnType<typeof setTimeout> | null = null;

  const hayFiltrosActivos = computed(
    () =>
      filtros.q.trim() !== "" ||
      filtros.estatus !== "" ||
      filtros.tipo_operacion !== "" ||
      filtros.sistema_solicitante !== "",
  );

  const paginaActual = computed(() => Math.floor(desplazamiento.value / LIMITE_POR_PAGINA) + 1);
  const totalPaginas = computed(() =>
    Math.max(1, Math.ceil(total.value / LIMITE_POR_PAGINA)),
  );
  const hayPaginaAnterior = computed(() => desplazamiento.value > 0);
  const hayPaginaSiguiente = computed(
    () => desplazamiento.value + LIMITE_POR_PAGINA < total.value,
  );

  function cancelarTemporizador(): void {
    if (temporizadorBusqueda !== null) {
      clearTimeout(temporizadorBusqueda);
      temporizadorBusqueda = null;
    }
  }

  async function cargar(): Promise<void> {
    if (controladorActivo) {
      controladorActivo.abort();
    }

    const controlador = new AbortController();
    controladorActivo = controlador;
    cargando.value = true;
    error.value = null;

    try {
      const resultado = await listarTransacciones(
        {
          q: filtros.q,
          estatus: filtros.estatus,
          tipo_operacion: filtros.tipo_operacion,
          sistema_solicitante: filtros.sistema_solicitante,
          limite: LIMITE_POR_PAGINA,
          desplazamiento: desplazamiento.value,
        },
        controlador.signal,
      );

      if (controladorActivo !== controlador) return;
      transacciones.value = resultado.transacciones;
      total.value = resultado.total;
    } catch (causa) {
      if (causa instanceof DOMException && causa.name === "AbortError") {
        return;
      }
      if (controladorActivo !== controlador) return;

      error.value =
        causa instanceof ErrorServicio
          ? causa.message
          : "No se pudo conectar con el servicio del Banco.";
    } finally {
      if (controladorActivo === controlador) {
        cargando.value = false;
      }
    }
  }

  function actualizarBusqueda(valor: string): void {
    filtros.q = valor;
    cancelarTemporizador();
    temporizadorBusqueda = setTimeout(() => {
      temporizadorBusqueda = null;
      desplazamiento.value = 0;
      void cargar();
    }, DEBOUNCE_BUSQUEDA_MS);
  }

  function actualizarSelect<K extends "estatus" | "tipo_operacion" | "sistema_solicitante">(
    campo: K,
    valor: EstadoFiltrosBitacora[K],
  ): void {
    filtros[campo] = valor;
    cancelarTemporizador();
    desplazamiento.value = 0;
    void cargar();
  }

  function actualizarEstatus(valor: Estatus | ""): void {
    actualizarSelect("estatus", valor);
  }

  function actualizarTipoOperacion(valor: TipoOperacion | ""): void {
    actualizarSelect("tipo_operacion", valor);
  }

  function actualizarSistemaSolicitante(valor: SistemaSolicitante | ""): void {
    actualizarSelect("sistema_solicitante", valor);
  }

  function limpiarFiltros(): void {
    cancelarTemporizador();
    filtros.q = "";
    filtros.estatus = "";
    filtros.tipo_operacion = "";
    filtros.sistema_solicitante = "";
    desplazamiento.value = 0;
    void cargar();
  }

  function irPaginaAnterior(): void {
    if (!hayPaginaAnterior.value) return;
    desplazamiento.value = Math.max(0, desplazamiento.value - LIMITE_POR_PAGINA);
    void cargar();
  }

  function irPaginaSiguiente(): void {
    if (!hayPaginaSiguiente.value) return;
    desplazamiento.value += LIMITE_POR_PAGINA;
    void cargar();
  }

  onMounted(() => {
    void cargar();
  });

  onScopeDispose(() => {
    cancelarTemporizador();
    if (controladorActivo) {
      controladorActivo.abort();
      controladorActivo = null;
    }
  });

  return {
    filtros,
    desplazamiento,
    transacciones,
    total,
    cargando,
    error,
    hayFiltrosActivos,
    paginaActual,
    totalPaginas,
    hayPaginaAnterior,
    hayPaginaSiguiente,
    actualizarBusqueda,
    actualizarEstatus,
    actualizarTipoOperacion,
    actualizarSistemaSolicitante,
    recargar: cargar,
    limpiarFiltros,
    irPaginaAnterior,
    irPaginaSiguiente,
  };
}
