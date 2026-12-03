import { computed, onMounted, onScopeDispose, reactive, ref, watch } from "vue";
import { useRoute, useRouter, type LocationQuery, type LocationQueryRaw } from "vue-router";

import {
  ErrorServicio,
  listarTransacciones,
  type CodigoRechazo,
  type Estatus,
  type ResumenTransaccion,
  type SistemaSolicitante,
  type TipoOperacion,
} from "@/api/transacciones";
import { CODIGOS_RECHAZO, SISTEMAS_SOLICITANTES } from "@/lib/formato";

export interface EstadoFiltrosBitacora {
  q: string;
  estatus: Estatus | "";
  codigo_rechazo: CodigoRechazo | "";
  tipo_operacion: TipoOperacion | "";
  sistema_solicitante: SistemaSolicitante | "";
  desde: string;
  hasta: string;
}

export const TAMANOS_PAGINA = [25, 50, 100] as const;
export type TamanoPagina = (typeof TAMANOS_PAGINA)[number];

export const LIMITE_POR_PAGINA: TamanoPagina = 100;
export const INTERVALO_AUTO_REFRESCO_MS = 15_000;
const DEBOUNCE_BUSQUEDA_MS = 300;
const FECHA_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const FOLIO_OPERACION_RE = /^OP-\d{4}-\d{6}$/;

export interface EstadoBitacoraUrl {
  filtros: EstadoFiltrosBitacora;
  limite: TamanoPagina;
  desplazamiento: number;
  folio: string | null;
}

function primerValor(valor: LocationQuery[string]): string {
  if (Array.isArray(valor)) return typeof valor[0] === "string" ? valor[0] : "";
  return typeof valor === "string" ? valor : "";
}

function enOpciones<T extends string>(valor: string, opciones: readonly T[]): T | "" {
  return (opciones as readonly string[]).includes(valor) ? (valor as T) : "";
}

function fechaIsoValida(valor: string): string {
  if (!FECHA_ISO_RE.test(valor)) return "";
  const marca = Date.parse(`${valor}T00:00:00Z`);
  if (Number.isNaN(marca)) return "";
  return new Date(marca).toISOString().startsWith(valor) ? valor : "";
}

export function leerEstadoDesdeQuery(query: LocationQuery): EstadoBitacoraUrl {
  const q = primerValor(query.q).trim().slice(0, 120);
  const estatus = enOpciones<Estatus>(primerValor(query.estatus), ["APROBADA", "RECHAZADA"]);
  const codigo =
    estatus === "APROBADA"
      ? ""
      : enOpciones<CodigoRechazo>(primerValor(query.codigo_rechazo), CODIGOS_RECHAZO);
  const tipoOperacion = enOpciones<TipoOperacion>(primerValor(query.tipo_operacion), [
    "DEPOSITO",
    "RETIRO",
    "TRANSFERENCIA",
  ]);
  const sistemaSolicitante = enOpciones<SistemaSolicitante>(
    primerValor(query.sistema_solicitante),
    SISTEMAS_SOLICITANTES,
  );
  const desde = fechaIsoValida(primerValor(query.desde));
  let hasta = fechaIsoValida(primerValor(query.hasta));
  if (desde && hasta && desde > hasta) {
    hasta = "";
  }

  const limiteNumero = Number.parseInt(primerValor(query.limite), 10);
  const limite = (TAMANOS_PAGINA as readonly number[]).includes(limiteNumero)
    ? (limiteNumero as TamanoPagina)
    : LIMITE_POR_PAGINA;

  const paginaNumero = Number.parseInt(primerValor(query.pagina), 10);
  const pagina = Number.isInteger(paginaNumero) && paginaNumero >= 1 ? paginaNumero : 1;

  const folioBruto = primerValor(query.folio);
  const folio = FOLIO_OPERACION_RE.test(folioBruto) ? folioBruto : null;

  return {
    filtros: {
      q,
      estatus,
      codigo_rechazo: codigo,
      tipo_operacion: tipoOperacion,
      sistema_solicitante: sistemaSolicitante,
      desde,
      hasta,
    },
    limite,
    desplazamiento: (pagina - 1) * limite,
    folio,
  };
}

export function construirQueryDesdeEstado(estado: EstadoBitacoraUrl): Record<string, string> {
  const query: Record<string, string> = {};
  const qLimpia = estado.filtros.q.trim();

  if (qLimpia) query.q = qLimpia;
  if (estado.filtros.estatus) query.estatus = estado.filtros.estatus;
  if (estado.filtros.codigo_rechazo && estado.filtros.estatus !== "APROBADA") {
    query.codigo_rechazo = estado.filtros.codigo_rechazo;
  }
  if (estado.filtros.tipo_operacion) query.tipo_operacion = estado.filtros.tipo_operacion;
  if (estado.filtros.sistema_solicitante) {
    query.sistema_solicitante = estado.filtros.sistema_solicitante;
  }
  if (estado.filtros.desde) query.desde = estado.filtros.desde;
  if (estado.filtros.hasta) query.hasta = estado.filtros.hasta;
  if (estado.limite !== LIMITE_POR_PAGINA) query.limite = String(estado.limite);

  const pagina = Math.floor(estado.desplazamiento / estado.limite) + 1;
  if (pagina > 1) query.pagina = String(pagina);
  if (estado.folio) query.folio = estado.folio;

  return query;
}

function serializarQueryCanonica(query: LocationQuery | Record<string, string>): string {
  return Object.keys(query)
    .sort()
    .map((clave) => `${clave}=${primerValor(query[clave])}`)
    .filter((par) => !par.endsWith("="))
    .join("&");
}

function claveConsultaListado(estado: EstadoBitacoraUrl): string {
  return serializarQueryCanonica(
    construirQueryDesdeEstado({ ...estado, folio: null }),
  );
}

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
        if (serializarQueryCanonica(nuevaQuery) === serializarQueryCanonica(construirQueryDesdeEstado(estadoActual()))) {
          return;
        }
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
