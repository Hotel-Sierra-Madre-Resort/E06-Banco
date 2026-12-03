import { computed, onMounted, onScopeDispose, reactive, ref, watch } from "vue";
import { useRoute, useRouter, type LocationQueryRaw } from "vue-router";

import {
  ErrorServicio,
  listarTransacciones,
  type CodigoRechazo,
  type Estatus,
  type ResumenTransaccion,
  type SistemaSolicitante,
  type TipoOperacion,
} from "@/api/transacciones";
import {
  LIMITE_POR_PAGINA,
  TAMANOS_PAGINA,
  claveConsultaListado,
  construirQueryDesdeEstado,
  fechaIsoValida,
  leerEstadoDesdeQuery,
  serializarQueryCanonica,
  type EstadoBitacoraUrl,
  type EstadoFiltrosBitacora,
  type TamanoPagina,
} from "@/lib/queryBitacora";

export {
  LIMITE_POR_PAGINA,
  TAMANOS_PAGINA,
  construirQueryDesdeEstado,
  leerEstadoDesdeQuery,
  type EstadoBitacoraUrl,
  type EstadoFiltrosBitacora,
  type TamanoPagina,
};

export const INTERVALO_AUTO_REFRESCO_MS = 15_000;
const DEBOUNCE_BUSQUEDA_MS = 300;

export function usarTransacciones() {
  const route = useRoute() as ReturnType<typeof useRoute> | undefined;
  const router = useRouter() as ReturnType<typeof useRouter> | undefined;
  const estadoInicial = leerEstadoDesdeQuery(route?.query ?? {});

  const filtros = reactive<EstadoFiltrosBitacora>({ ...estadoInicial.filtros });
  const limite = ref<TamanoPagina>(estadoInicial.limite);
  const desplazamiento = ref(estadoInicial.desplazamiento);
  const folioUrl = ref<string | null>(estadoInicial.folio);

  const transacciones = ref<ResumenTransaccion[]>([]);
  const total = ref(0);
  const cargando = ref(false);
  const error = ref<string | null>(null);
  const ultimaActualizacion = ref<Date | null>(null);
  const autoRefresco = ref(false);

  let controladorActivo: AbortController | null = null;
  let temporizadorBusqueda: ReturnType<typeof setTimeout> | null = null;
  let temporizadorAutoRefresco: ReturnType<typeof setInterval> | null = null;

  const hayFiltrosActivos = computed(
    () =>
      filtros.q.trim() !== "" ||
      filtros.estatus !== "" ||
      filtros.codigo_rechazo !== "" ||
      filtros.tipo_operacion !== "" ||
      filtros.sistema_solicitante !== "" ||
      filtros.desde !== "" ||
      filtros.hasta !== "",
  );

  const paginaActual = computed(() => Math.floor(desplazamiento.value / limite.value) + 1);
  const totalPaginas = computed(() => Math.max(1, Math.ceil(total.value / limite.value)));
  const hayPaginaAnterior = computed(() => desplazamiento.value > 0);
  const hayPaginaSiguiente = computed(() => desplazamiento.value + limite.value < total.value);

  function estadoActual(): EstadoBitacoraUrl {
    return {
      filtros: { ...filtros },
      limite: limite.value,
      desplazamiento: desplazamiento.value,
      folio: folioUrl.value,
    };
  }

  function sincronizarUrl(): void {
    if (!router || !route) return;
    const nuevaQuery = construirQueryDesdeEstado(estadoActual());
    if (serializarQueryCanonica(nuevaQuery) === serializarQueryCanonica(route.query)) {
      return;
    }
    void router.replace({ query: nuevaQuery as LocationQueryRaw });
  }

  function cancelarTemporizador(): void {
    if (temporizadorBusqueda !== null) {
      clearTimeout(temporizadorBusqueda);
      temporizadorBusqueda = null;
    }
  }

  function detenerIntervaloAutoRefresco(): void {
    if (temporizadorAutoRefresco !== null) {
      clearInterval(temporizadorAutoRefresco);
      temporizadorAutoRefresco = null;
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
          codigo_rechazo: filtros.codigo_rechazo,
          tipo_operacion: filtros.tipo_operacion,
          sistema_solicitante: filtros.sistema_solicitante,
          desde: filtros.desde,
          hasta: filtros.hasta,
          limite: limite.value,
          desplazamiento: desplazamiento.value,
        },
        controlador.signal,
      );

      if (controladorActivo !== controlador) return;
      transacciones.value = resultado.transacciones;
      total.value = resultado.total;
      ultimaActualizacion.value = new Date();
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
      sincronizarUrl();
      void cargar();
    }, DEBOUNCE_BUSQUEDA_MS);
  }

  function actualizarFiltro<
    K extends
      | "estatus"
      | "codigo_rechazo"
      | "tipo_operacion"
      | "sistema_solicitante"
      | "desde"
      | "hasta",
  >(campo: K, valor: EstadoFiltrosBitacora[K]): void {
    filtros[campo] = valor;
    if (campo === "estatus" && valor === "APROBADA") {
      filtros.codigo_rechazo = "";
    }
    if (campo === "desde" && filtros.desde && filtros.hasta && filtros.desde > filtros.hasta) {
      filtros.hasta = "";
    }
    if (campo === "hasta" && filtros.desde && filtros.hasta && filtros.hasta < filtros.desde) {
      filtros.desde = "";
    }
    cancelarTemporizador();
    desplazamiento.value = 0;
    sincronizarUrl();
    void cargar();
  }

  function actualizarEstatus(valor: Estatus | ""): void {
    actualizarFiltro("estatus", valor);
  }

  function actualizarCodigoRechazo(valor: CodigoRechazo | ""): void {
    actualizarFiltro("codigo_rechazo", valor);
  }

  function actualizarTipoOperacion(valor: TipoOperacion | ""): void {
    actualizarFiltro("tipo_operacion", valor);
  }

  function actualizarSistemaSolicitante(valor: SistemaSolicitante | ""): void {
    actualizarFiltro("sistema_solicitante", valor);
  }

  function actualizarDesde(valor: string): void {
    actualizarFiltro("desde", fechaIsoValida(valor));
  }

  function actualizarHasta(valor: string): void {
    actualizarFiltro("hasta", fechaIsoValida(valor));
  }

  function actualizarLimite(nuevoLimite: TamanoPagina): void {
    if (limite.value === nuevoLimite) return;
    limite.value = nuevoLimite;
    desplazamiento.value = 0;
    sincronizarUrl();
    void cargar();
  }

  function limpiarFiltros(): void {
    cancelarTemporizador();
    filtros.q = "";
    filtros.estatus = "";
    filtros.codigo_rechazo = "";
    filtros.tipo_operacion = "";
    filtros.sistema_solicitante = "";
    filtros.desde = "";
    filtros.hasta = "";
    desplazamiento.value = 0;
    sincronizarUrl();
    void cargar();
  }

  function irPaginaAnterior(): void {
    if (!hayPaginaAnterior.value) return;
    desplazamiento.value = Math.max(0, desplazamiento.value - limite.value);
    sincronizarUrl();
    void cargar();
  }

  function irPaginaSiguiente(): void {
    if (!hayPaginaSiguiente.value) return;
    desplazamiento.value += limite.value;
    sincronizarUrl();
    void cargar();
  }

  function seleccionarFolioUrl(folio: string | null): void {
    folioUrl.value = folio;
    sincronizarUrl();
  }

  function alternarAutoRefresco(): void {
    autoRefresco.value = !autoRefresco.value;
    if (autoRefresco.value) {
      detenerIntervaloAutoRefresco();
      temporizadorAutoRefresco = setInterval(() => {
        if (typeof document !== "undefined" && document.visibilityState === "hidden") {
          return;
        }
        if (cargando.value) return;
        void cargar();
      }, INTERVALO_AUTO_REFRESCO_MS);
    } else {
      detenerIntervaloAutoRefresco();
    }
  }

  if (route) {
    watch(
      () => route.query,
      (nuevaQuery) => {
        if (
          serializarQueryCanonica(nuevaQuery) ===
          serializarQueryCanonica(construirQueryDesdeEstado(estadoActual()))
        ) {
          return;
        }
        cancelarTemporizador();
        const claveAnterior = claveConsultaListado(estadoActual());
        const siguiente = leerEstadoDesdeQuery(nuevaQuery);
        Object.assign(filtros, siguiente.filtros);
        limite.value = siguiente.limite;
        desplazamiento.value = siguiente.desplazamiento;
        folioUrl.value = siguiente.folio;
        if (claveConsultaListado(siguiente) !== claveAnterior) {
          void cargar();
        }
      },
    );
  }

  onMounted(() => {
    void cargar();
  });

  onScopeDispose(() => {
    cancelarTemporizador();
    detenerIntervaloAutoRefresco();
    if (controladorActivo) {
      controladorActivo.abort();
      controladorActivo = null;
    }
  });

  return {
    filtros,
    limite,
    desplazamiento,
    folioUrl,
    transacciones,
    total,
    cargando,
    error,
    ultimaActualizacion,
    autoRefresco,
    hayFiltrosActivos,
    paginaActual,
    totalPaginas,
    hayPaginaAnterior,
    hayPaginaSiguiente,
    actualizarBusqueda,
    actualizarEstatus,
    actualizarCodigoRechazo,
    actualizarTipoOperacion,
    actualizarSistemaSolicitante,
    actualizarDesde,
    actualizarHasta,
    actualizarLimite,
    recargar: cargar,
    limpiarFiltros,
    irPaginaAnterior,
    irPaginaSiguiente,
    seleccionarFolioUrl,
    alternarAutoRefresco,
  };
}
