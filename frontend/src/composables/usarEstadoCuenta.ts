import { computed, onMounted, onScopeDispose, ref, watch } from "vue";
import { useRoute, useRouter, type LocationQueryRaw } from "vue-router";

import {
  listarMovimientosCuenta,
  obtenerDetalleCuenta,
  type DetalleCuenta,
  type MovimientoCuenta,
  type PeriodoEstadoCuenta,
} from "@/api/cuentas";
import { ErrorServicio } from "@/api/transacciones";
import {
  MAX_DESPLAZAMIENTO,
  fechaIsoValida,
  serializarQueryCanonica,
  type TamanoPagina,
} from "@/lib/queryBitacora";
import {
  claveConsultaEstadoCuenta,
  construirQueryEstadoCuenta,
  leerEstadoCuentaDesdeQuery,
  type EstadoCuentaDetalleUrl,
} from "@/lib/queryEstadoCuenta";
import { calcularRangoDias } from "@/lib/series";

export function usarEstadoCuenta() {
  const route = useRoute();
  const router = useRouter();
  const estadoInicial = leerEstadoCuentaDesdeQuery(route.query);

  const desde = ref(estadoInicial.desde);
  const hasta = ref(estadoInicial.hasta);
  const todo = ref(estadoInicial.todo);
  const limite = ref<TamanoPagina>(estadoInicial.limite);
  const limiteAplicado = ref<TamanoPagina>(estadoInicial.limite);
  const desplazamiento = ref(estadoInicial.desplazamiento);
  const desplazamientoAplicado = ref(estadoInicial.desplazamiento);
  const folioUrl = ref<string | null>(estadoInicial.folio);

  const cuenta = ref<DetalleCuenta | null>(null);
  const periodo = ref<PeriodoEstadoCuenta | null>(null);
  const movimientos = ref<MovimientoCuenta[]>([]);
  const total = ref(0);
  const cargando = ref(false);
  const error = ref<string | null>(null);
  const noEncontrada = ref(false);
  const ultimaActualizacion = ref<Date | null>(null);

  let controladorActivo: AbortController | null = null;

  const numeroCuenta = computed(() =>
    typeof route.params.numero === "string" ? route.params.numero : "",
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

  function estadoActual(): EstadoCuentaDetalleUrl {
    return {
      desde: desde.value,
      hasta: hasta.value,
      todo: todo.value,
      limite: limite.value,
      desplazamiento: desplazamiento.value,
      folio: folioUrl.value,
    };
  }

  function sincronizarUrl(): void {
    const nueva = construirQueryEstadoCuenta(estadoActual());
    if (serializarQueryCanonica(nueva) === serializarQueryCanonica(route.query)) return;
    void router.replace({ query: nueva as LocationQueryRaw });
  }

  async function cargar(): Promise<void> {
    const numero = numeroCuenta.value;
    if (!numero) return;

    if (controladorActivo) controladorActivo.abort();
    const controlador = new AbortController();
    controladorActivo = controlador;

    cargando.value = true;
    error.value = null;
    noEncontrada.value = false;

    const limiteSolicitado = limite.value;
    const desplazamientoSolicitado = desplazamiento.value;

    try {
      const [detalle, estado] = await Promise.all([
        obtenerDetalleCuenta(numero, controlador.signal),
        listarMovimientosCuenta(
          numero,
          {
            desde: todo.value ? undefined : desde.value || undefined,
            hasta: todo.value ? undefined : hasta.value || undefined,
            limite: limiteSolicitado,
            desplazamiento: desplazamientoSolicitado,
          },
          controlador.signal,
        ),
      ]);
      if (controladorActivo !== controlador) return;
      cuenta.value = detalle;
      periodo.value = estado.periodo;
      movimientos.value = estado.movimientos;
      total.value = estado.total;
      limiteAplicado.value = limiteSolicitado;
      desplazamientoAplicado.value = desplazamientoSolicitado;
      ultimaActualizacion.value = new Date();
    } catch (causa) {
      if (causa instanceof DOMException && causa.name === "AbortError") return;
      if (controladorActivo !== controlador) return;
      if (causa instanceof ErrorServicio && causa.estadoHttp === 404) {
        noEncontrada.value = true;
        cuenta.value = null;
        periodo.value = null;
        movimientos.value = [];
        total.value = 0;
        return;
      }
      error.value =
        causa instanceof ErrorServicio
          ? causa.message
          : "No se pudo consultar el estado de cuenta.";
    } finally {
      if (controladorActivo === controlador) {
        cargando.value = false;
      }
    }
  }

  function seleccionarDias(dias: number | null): void {
    desplazamiento.value = 0;
    if (dias === null) {
      todo.value = true;
      desde.value = "";
      hasta.value = "";
    } else {
      const rango = calcularRangoDias(dias);
      todo.value = false;
      desde.value = rango.desde;
      hasta.value = rango.hasta;
    }
    sincronizarUrl();
    void cargar();
  }

  function actualizarDesde(valor: string): void {
    const limpio = fechaIsoValida(valor);
    todo.value = !limpio && !hasta.value;
    desde.value = limpio;
    if (limpio && hasta.value && limpio > hasta.value) {
      hasta.value = "";
    }
    desplazamiento.value = 0;
    sincronizarUrl();
    void cargar();
  }

  function actualizarHasta(valor: string): void {
    const limpio = fechaIsoValida(valor);
    if (desde.value && limpio && limpio < desde.value) {
      desde.value = "";
    }
    todo.value = !desde.value && !limpio;
    hasta.value = limpio;
    desplazamiento.value = 0;
    sincronizarUrl();
    void cargar();
  }

  function actualizarLimite(nuevoLimite: TamanoPagina): void {
    limite.value = nuevoLimite;
    desplazamiento.value = 0;
    sincronizarUrl();
    void cargar();
  }

  function irPaginaAnterior(): void {
    if (!hayPaginaAnterior.value) return;
    desplazamiento.value = Math.max(0, desplazamientoAplicado.value - limiteAplicado.value);
    sincronizarUrl();
    void cargar();
  }

  function irPaginaSiguiente(): void {
    if (!hayPaginaSiguiente.value) return;
    desplazamiento.value = desplazamientoAplicado.value + limiteAplicado.value;
    sincronizarUrl();
    void cargar();
  }

  function seleccionarFolioUrl(folio: string | null): void {
    folioUrl.value = folio;
    sincronizarUrl();
  }

  watch(
    () => [route.params.numero, route.query] as const,
    ([nuevoNumero, nuevaQuery], [anteriorNumero]) => {
      const estado = leerEstadoCuentaDesdeQuery(nuevaQuery);
      if (nuevoNumero !== anteriorNumero) {
        cuenta.value = null;
        periodo.value = null;
        movimientos.value = [];
        total.value = 0;
        error.value = null;
        noEncontrada.value = false;
        desde.value = estado.desde;
        hasta.value = estado.hasta;
        todo.value = estado.todo;
        limite.value = estado.limite;
        limiteAplicado.value = estado.limite;
        desplazamiento.value = estado.desplazamiento;
        desplazamientoAplicado.value = estado.desplazamiento;
        folioUrl.value = estado.folio;
        void cargar();
        return;
      }
      folioUrl.value = estado.folio;
      if (claveConsultaEstadoCuenta(estado) === claveConsultaEstadoCuenta(estadoActual())) return;
      desde.value = estado.desde;
      hasta.value = estado.hasta;
      todo.value = estado.todo;
      limite.value = estado.limite;
      desplazamiento.value = estado.desplazamiento;
      void cargar();
    },
  );

  onMounted(() => {
    void cargar();
  });

  onScopeDispose(() => {
    if (controladorActivo) {
      controladorActivo.abort();
      controladorActivo = null;
    }
  });

  return {
    numeroCuenta,
    desde,
    hasta,
    todo,
    limite,
    desplazamientoAplicado,
    folioUrl,
    cuenta,
    periodo,
    movimientos,
    total,
    cargando,
    error,
    noEncontrada,
    ultimaActualizacion,
    paginaActual,
    totalPaginas,
    hayPaginaAnterior,
    hayPaginaSiguiente,
    recargar: cargar,
    seleccionarDias,
    actualizarDesde,
    actualizarHasta,
    actualizarLimite,
    irPaginaAnterior,
    irPaginaSiguiente,
    seleccionarFolioUrl,
  };
}
