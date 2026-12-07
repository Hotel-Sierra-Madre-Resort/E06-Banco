import { computed, onMounted, onScopeDispose, reactive, ref, watch } from "vue";
import { useRoute, useRouter, type LocationQueryRaw } from "vue-router";

import {
  listarCuentas,
  type EstatusCuenta,
  type ResumenCuenta,
  type TipoCliente,
} from "@/api/cuentas";
import { ErrorServicio, type SistemaSolicitante } from "@/api/transacciones";
import { MAX_DESPLAZAMIENTO, serializarQueryCanonica, type TamanoPagina } from "@/lib/queryBitacora";
import {
  claveCuentasQuery,
  construirQueryCuentas,
  crearFiltrosCuentasVacios,
  leerEstadoCuentasDesdeQuery,
  type EstadoCuentasUrl,
  type EstadoFiltrosCuentas,
} from "@/lib/queryCuentas";

const DEBOUNCE_BUSQUEDA_MS = 300;

export function usarCuentas() {
  const route = useRoute();
  const router = useRouter();
  const estadoInicial = leerEstadoCuentasDesdeQuery(route.query);

  const filtros = reactive<EstadoFiltrosCuentas>({ ...estadoInicial.filtros });
  const limite = ref<TamanoPagina>(estadoInicial.limite);
  const limiteAplicado = ref<TamanoPagina>(estadoInicial.limite);
  const desplazamiento = ref(estadoInicial.desplazamiento);
  const desplazamientoAplicado = ref(estadoInicial.desplazamiento);

  const cuentas = ref<ResumenCuenta[]>([]);
  const total = ref(0);
  const cargando = ref(false);
  const error = ref<string | null>(null);
  const ultimaActualizacion = ref<Date | null>(null);

  let controladorActivo: AbortController | null = null;
  let temporizadorBusqueda: ReturnType<typeof setTimeout> | null = null;

  const hayFiltrosActivos = computed(() =>
    Object.values(filtros).some((valor) => valor.trim() !== ""),
  );
  const paginaActual = computed(
    () => Math.floor(desplazamientoAplicado.value / limiteAplicado.value) + 1,
  );
  const totalPaginas = computed(() => Math.max(1, Math.ceil(total.value / limiteAplicado.value)));
  const hayPaginaAnterior = computed(() => desplazamientoAplicado.value > 0);
  const hayPaginaSiguiente = computed(() => {
    const siguiente = desplazamientoAplicado.value + limiteAplicado.value;
    return siguiente < total.value && siguiente <= MAX_DESPLAZAMIENTO;
  });

  function estadoActual(): EstadoCuentasUrl {
    return {
      filtros: { ...filtros },
      limite: limite.value,
      desplazamiento: desplazamiento.value,
    };
  }

  function sincronizarUrl(): void {
    const nueva = construirQueryCuentas(estadoActual());
    if (serializarQueryCanonica(nueva) === serializarQueryCanonica(route.query)) return;
    void router.replace({ query: nueva as LocationQueryRaw });
  }

  function cancelarBusquedaPendiente(): void {
    if (temporizadorBusqueda !== null) {
      clearTimeout(temporizadorBusqueda);
      temporizadorBusqueda = null;
    }
  }

  async function cargar(): Promise<void> {
    if (controladorActivo) controladorActivo.abort();
    const controlador = new AbortController();
    controladorActivo = controlador;

    cargando.value = true;
    error.value = null;
    const limiteSolicitado = limite.value;
    const desplazamientoSolicitado = desplazamiento.value;

    try {
      const resultado = await listarCuentas(
        {
          q: filtros.q,
          sistema: filtros.sistema,
          tipo_cliente: filtros.tipo_cliente,
          estatus: filtros.estatus,
          limite: limiteSolicitado,
          desplazamiento: desplazamientoSolicitado,
        },
        controlador.signal,
      );
      if (controladorActivo !== controlador) return;
      if (desplazamientoSolicitado > 0 && resultado.cuentas.length === 0) {
        desplazamiento.value =
          resultado.total === 0
            ? 0
            : Math.floor((resultado.total - 1) / limiteSolicitado) * limiteSolicitado;
        sincronizarUrl();
        return cargar();
      }
      cuentas.value = resultado.cuentas;
      total.value = resultado.total;
      limiteAplicado.value = limiteSolicitado;
      desplazamientoAplicado.value = desplazamientoSolicitado;
      ultimaActualizacion.value = new Date();
    } catch (causa) {
      if (causa instanceof DOMException && causa.name === "AbortError") return;
      if (controladorActivo !== controlador) return;
      error.value =
        causa instanceof ErrorServicio
          ? causa.message
          : "No se pudo consultar el listado de cuentas.";
    } finally {
      if (controladorActivo === controlador) {
        cargando.value = false;
      }
    }
  }

  function aplicarCambioInmediato(): void {
    cancelarBusquedaPendiente();
    desplazamiento.value = 0;
    sincronizarUrl();
    void cargar();
  }

  function actualizarBusqueda(valor: string): void {
    filtros.q = valor.replace(/\0/g, "").slice(0, 120);
    cancelarBusquedaPendiente();
    temporizadorBusqueda = setTimeout(() => {
      temporizadorBusqueda = null;
      desplazamiento.value = 0;
      sincronizarUrl();
      void cargar();
    }, DEBOUNCE_BUSQUEDA_MS);
  }

  function actualizarSistema(valor: SistemaSolicitante | ""): void {
    filtros.sistema = valor;
    aplicarCambioInmediato();
  }

  function actualizarTipoCliente(valor: TipoCliente | ""): void {
    filtros.tipo_cliente = valor;
    aplicarCambioInmediato();
  }

  function actualizarEstatus(valor: EstatusCuenta | ""): void {
    filtros.estatus = valor;
    aplicarCambioInmediato();
  }

  function actualizarLimite(nuevoLimite: TamanoPagina): void {
    limite.value = nuevoLimite;
    aplicarCambioInmediato();
  }

  function limpiarFiltros(): void {
    cancelarBusquedaPendiente();
    Object.assign(filtros, crearFiltrosCuentasVacios());
    desplazamiento.value = 0;
    sincronizarUrl();
    void cargar();
  }

  function irPaginaAnterior(): void {
    if (!hayPaginaAnterior.value) return;
    cancelarBusquedaPendiente();
    desplazamiento.value = Math.max(0, desplazamientoAplicado.value - limiteAplicado.value);
    sincronizarUrl();
    void cargar();
  }

  function irPaginaSiguiente(): void {
    if (!hayPaginaSiguiente.value) return;
    cancelarBusquedaPendiente();
    desplazamiento.value = desplazamientoAplicado.value + limiteAplicado.value;
    sincronizarUrl();
    void cargar();
  }

  watch(
    () => route.query,
    (nuevaQuery) => {
      const estado = leerEstadoCuentasDesdeQuery(nuevaQuery);
      if (claveCuentasQuery(estado) === claveCuentasQuery(estadoActual())) return;
      cancelarBusquedaPendiente();
      Object.assign(filtros, estado.filtros);
      limite.value = estado.limite;
      desplazamiento.value = estado.desplazamiento;
      void cargar();
    },
  );

  onMounted(() => {
    void cargar();
  });

  onScopeDispose(() => {
    cancelarBusquedaPendiente();
    if (controladorActivo) {
      controladorActivo.abort();
      controladorActivo = null;
    }
  });

  function recargar(): Promise<void> {
    cancelarBusquedaPendiente();
    sincronizarUrl();
    return cargar();
  }

  return {
    filtros,
    limite,
    desplazamientoAplicado,
    cuentas,
    total,
    cargando,
    error,
    ultimaActualizacion,
    hayFiltrosActivos,
    paginaActual,
    totalPaginas,
    hayPaginaAnterior,
    hayPaginaSiguiente,
    actualizarBusqueda,
    actualizarSistema,
    actualizarTipoCliente,
    actualizarEstatus,
    actualizarLimite,
    limpiarFiltros,
    irPaginaAnterior,
    irPaginaSiguiente,
    recargar,
  };
}
