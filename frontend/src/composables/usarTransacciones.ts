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
  claveConsultaListado,
  construirQueryDesdeEstado,
  crearFiltrosVacios,
  leerEstadoDesdeQuery,
  type EstadoBitacoraUrl,
  type EstadoFiltrosBitacora,
} from "@/lib/queryBitacora";
import {
  MAX_DESPLAZAMIENTO,
  fechaIsoValida,
  serializarQueryCanonica,
  type TamanoPagina,
} from "@/lib/queryUrl";

export const INTERVALO_AUTO_REFRESCO_MS = 15_000;
const DEBOUNCE_BUSQUEDA_MS = 300;

export interface OpcionesTransacciones {
  alAutoRefrescar?: () => void;
}

export function usarTransacciones(opciones: OpcionesTransacciones = {}) {
  const route = useRoute();
  const router = useRouter();
  const estadoInicial = leerEstadoDesdeQuery(route.query);

  const filtros = reactive<EstadoFiltrosBitacora>({ ...estadoInicial.filtros });
  const filtrosAplicados = ref<EstadoFiltrosBitacora>({ ...estadoInicial.filtros });
  const limite = ref<TamanoPagina>(estadoInicial.limite);
  const limiteAplicado = ref<TamanoPagina>(estadoInicial.limite);
  const desplazamiento = ref(estadoInicial.desplazamiento);
  const desplazamientoAplicado = ref(estadoInicial.desplazamiento);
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

  const hayFiltrosActivos = computed(() =>
    Object.values(filtros).some((valor) => valor.trim() !== ""),
  );

  const paginaActual = computed(
    () => Math.floor(desplazamientoAplicado.value / limiteAplicado.value) + 1,
  );
  const totalPaginas = computed(() => Math.max(1, Math.ceil(total.value / limiteAplicado.value)));
  const hayPaginaAnterior = computed(() => desplazamientoAplicado.value > 0);
  const hayPaginaSiguiente = computed(() => {
    const siguienteDesplazamiento = desplazamientoAplicado.value + limiteAplicado.value;
    return siguienteDesplazamiento < total.value && siguienteDesplazamiento <= MAX_DESPLAZAMIENTO;
  });

  function estadoActual(): EstadoBitacoraUrl {
    return {
      filtros: { ...filtros },
      limite: limite.value,
      desplazamiento: desplazamiento.value,
      folio: folioUrl.value,
    };
  }

  function sincronizarUrl(): void {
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
    const filtrosConsulta = { ...filtros };
    const limiteConsulta = limite.value;
    const desplazamientoConsulta = desplazamiento.value;

    try {
      const resultado = await listarTransacciones(
        {
          ...filtrosConsulta,
          limite: limiteConsulta,
          desplazamiento: desplazamientoConsulta,
        },
        controlador.signal,
      );

      if (controladorActivo !== controlador) return;
      const desplazamientoUltimaPagina =
        Math.max(0, Math.ceil(resultado.total / limiteConsulta) - 1) * limiteConsulta;
      const paginaFueraDeRango =
        resultado.transacciones.length === 0 && desplazamientoConsulta > desplazamientoUltimaPagina;
      if (paginaFueraDeRango) {
        desplazamiento.value = desplazamientoUltimaPagina;
        sincronizarUrl();
        void cargar();
        return;
      }
      filtrosAplicados.value = filtrosConsulta;
      limiteAplicado.value = limiteConsulta;
      desplazamientoAplicado.value = desplazamientoConsulta;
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

  function recargar(): Promise<void> {
    if (temporizadorBusqueda !== null) {
      cancelarTemporizador();
      desplazamiento.value = 0;
      sincronizarUrl();
    }
    return cargar();
  }

  function aplicarYRecargar(reiniciarPagina = false): void {
    if (reiniciarPagina) {
      desplazamiento.value = 0;
    }
    sincronizarUrl();
    void cargar();
  }

  function actualizarBusqueda(valor: string): void {
    filtros.q = valor.replace(/\0/g, "");
    cancelarTemporizador();
    temporizadorBusqueda = setTimeout(() => {
      temporizadorBusqueda = null;
      aplicarYRecargar(true);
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
    aplicarYRecargar(true);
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
    cancelarTemporizador();
    limite.value = nuevoLimite;
    aplicarYRecargar(true);
  }

  function limpiarFiltros(): void {
    cancelarTemporizador();
    Object.assign(filtros, crearFiltrosVacios());
    aplicarYRecargar(true);
  }

  function irPaginaAnterior(): void {
    if (!hayPaginaAnterior.value) return;
    cancelarTemporizador();
    limite.value = limiteAplicado.value;
    desplazamiento.value = Math.max(0, desplazamientoAplicado.value - limiteAplicado.value);
    aplicarYRecargar();
  }

  function irPaginaSiguiente(): void {
    if (!hayPaginaSiguiente.value) return;
    cancelarTemporizador();
    limite.value = limiteAplicado.value;
    desplazamiento.value = desplazamientoAplicado.value + limiteAplicado.value;
    aplicarYRecargar();
  }

  function seleccionarFolioUrl(folio: string | null): void {
    folioUrl.value = folio;
    sincronizarUrl();
  }

  function alternarAutoRefresco(): void {
    autoRefresco.value = !autoRefresco.value;
    if (!autoRefresco.value) {
      detenerIntervaloAutoRefresco();
      return;
    }
    temporizadorAutoRefresco = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      if (cargando.value || temporizadorBusqueda !== null) return;
      void cargar();
      opciones.alAutoRefrescar?.();
    }, INTERVALO_AUTO_REFRESCO_MS);
  }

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
    filtrosAplicados,
    limite,
    desplazamientoAplicado,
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
    recargar,
    limpiarFiltros,
    irPaginaAnterior,
    irPaginaSiguiente,
    seleccionarFolioUrl,
    alternarAutoRefresco,
  };
}
