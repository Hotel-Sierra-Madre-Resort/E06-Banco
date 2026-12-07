import { computed, onMounted, onScopeDispose, reactive, ref, watch } from "vue";
import { useRoute, useRouter, type LocationQueryRaw } from "vue-router";

import { listarMovimientos, type MovimientoLibro } from "@/api/movimientos";
import {
  ErrorServicio,
  type OrigenTransaccion,
  type TipoMovimiento,
  type TipoOperacion,
} from "@/api/transacciones";
import {
  CUENTA_EXACTA_RE,
  claveConsultaMovimientos,
  construirQueryMovimientosDesdeEstado,
  crearFiltrosMovimientosVacios,
  leerEstadoMovimientosDesdeQuery,
  type EstadoFiltrosMovimientos,
  type EstadoMovimientosUrl,
} from "@/lib/queryMovimientos";
import {
  MAX_DESPLAZAMIENTO,
  fechaIsoValida,
  serializarQueryCanonica,
  type TamanoPagina,
} from "@/lib/queryUrl";

const DEBOUNCE_BUSQUEDA_MS = 300;

export function usarMovimientos() {
  const route = useRoute();
  const router = useRouter();
  const estadoInicial = leerEstadoMovimientosDesdeQuery(route.query);

  const filtros = reactive<EstadoFiltrosMovimientos>({ ...estadoInicial.filtros });
  const filtrosAplicados = ref<EstadoFiltrosMovimientos>({ ...estadoInicial.filtros });
  const limite = ref<TamanoPagina>(estadoInicial.limite);
  const limiteAplicado = ref<TamanoPagina>(estadoInicial.limite);
  const desplazamiento = ref(estadoInicial.desplazamiento);
  const desplazamientoAplicado = ref(estadoInicial.desplazamiento);
  const folioUrl = ref<string | null>(estadoInicial.folio);

  const movimientos = ref<MovimientoLibro[]>([]);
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
    const siguienteDesplazamiento = desplazamientoAplicado.value + limiteAplicado.value;
    return siguienteDesplazamiento < total.value && siguienteDesplazamiento <= MAX_DESPLAZAMIENTO;
  });

  function numeroCuentaParaUrl(): string {
    return filtros.numero_cuenta === "" || CUENTA_EXACTA_RE.test(filtros.numero_cuenta)
      ? filtros.numero_cuenta
      : filtrosAplicados.value.numero_cuenta;
  }

  function estadoActual(): EstadoMovimientosUrl {
    return {
      filtros: { ...filtros, numero_cuenta: numeroCuentaParaUrl() },
      limite: limite.value,
      desplazamiento: desplazamiento.value,
      folio: folioUrl.value,
    };
  }

  function sincronizarUrl(): void {
    const nuevaQuery = construirQueryMovimientosDesdeEstado(estadoActual());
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

  async function cargar(): Promise<void> {
    if (controladorActivo) {
      controladorActivo.abort();
    }

    const controlador = new AbortController();
    controladorActivo = controlador;
    cargando.value = true;
    error.value = null;
    const numeroCuentaValida = CUENTA_EXACTA_RE.test(filtros.numero_cuenta)
      ? filtros.numero_cuenta
      : "";
    const filtrosConsulta: EstadoFiltrosMovimientos = {
      ...filtros,
      numero_cuenta: numeroCuentaValida,
    };
    const limiteConsulta = limite.value;
    const desplazamientoConsulta = desplazamiento.value;

    try {
      const resultado = await listarMovimientos(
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
        resultado.movimientos.length === 0 && desplazamientoConsulta > desplazamientoUltimaPagina;
      if (paginaFueraDeRango) {
        desplazamiento.value = desplazamientoUltimaPagina;
        sincronizarUrl();
        void cargar();
        return;
      }
      filtrosAplicados.value = filtrosConsulta;
      limiteAplicado.value = limiteConsulta;
      desplazamientoAplicado.value = desplazamientoConsulta;
      movimientos.value = resultado.movimientos;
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

  function actualizarNumeroCuenta(valor: string): void {
    const limpio = valor.replace(/\D/g, "").slice(0, 10);
    filtros.numero_cuenta = limpio;
    if (limpio === "" || CUENTA_EXACTA_RE.test(limpio)) {
      if (limpio === "" && filtrosAplicados.value.numero_cuenta === "") {
        return;
      }
      cancelarTemporizador();
      aplicarYRecargar(true);
    }
  }

  function actualizarFiltro<
    K extends "tipo_movimiento" | "tipo_operacion" | "sistema_solicitante" | "desde" | "hasta",
  >(campo: K, valor: EstadoFiltrosMovimientos[K]): void {
    filtros[campo] = valor;
    if (campo === "desde" && filtros.desde && filtros.hasta && filtros.desde > filtros.hasta) {
      filtros.hasta = "";
    }
    if (campo === "hasta" && filtros.desde && filtros.hasta && filtros.hasta < filtros.desde) {
      filtros.desde = "";
    }
    cancelarTemporizador();
    aplicarYRecargar(true);
  }

  function actualizarTipoMovimiento(valor: TipoMovimiento | ""): void {
    actualizarFiltro("tipo_movimiento", valor);
  }

  function actualizarTipoOperacion(valor: TipoOperacion | ""): void {
    actualizarFiltro("tipo_operacion", valor);
  }

  function actualizarSistemaSolicitante(valor: OrigenTransaccion | ""): void {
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
    Object.assign(filtros, crearFiltrosMovimientosVacios());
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

  watch(
    () => route.query,
    (nuevaQuery) => {
      if (
        serializarQueryCanonica(nuevaQuery) ===
        serializarQueryCanonica(construirQueryMovimientosDesdeEstado(estadoActual()))
      ) {
        return;
      }
      cancelarTemporizador();
      const claveAnterior = claveConsultaMovimientos(estadoActual());
      const siguiente = leerEstadoMovimientosDesdeQuery(nuevaQuery);
      Object.assign(filtros, siguiente.filtros);
      limite.value = siguiente.limite;
      desplazamiento.value = siguiente.desplazamiento;
      folioUrl.value = siguiente.folio;
      if (claveConsultaMovimientos(siguiente) !== claveAnterior) {
        void cargar();
      }
    },
  );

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
    filtrosAplicados,
    limite,
    desplazamientoAplicado,
    folioUrl,
    movimientos,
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
    actualizarNumeroCuenta,
    actualizarTipoMovimiento,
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
  };
}
