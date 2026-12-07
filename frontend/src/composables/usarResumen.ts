import { onMounted, onScopeDispose, reactive, ref, watch } from "vue";
import { useRoute, useRouter, type LocationQueryRaw } from "vue-router";

import { obtenerResumen, type ResumenOperacion } from "@/api/resumen";
import { ErrorServicio } from "@/api/transacciones";
import { fechaIsoValida, serializarQueryCanonica } from "@/lib/queryBitacora";
import {
  clavePanelQuery,
  construirQueryPanel,
  leerRangoPanelDesdeQuery,
  type EstadoPanelUrl,
} from "@/lib/queryPanel";
import { calcularRangoDias } from "@/lib/series";

export function usarResumen() {
  const route = useRoute();
  const router = useRouter();
  const rangoInicial = leerRangoPanelDesdeQuery(route.query);

  const rango = reactive<EstadoPanelUrl>({ ...rangoInicial });
  const resumen = ref<ResumenOperacion | null>(null);
  const cargando = ref(false);
  const error = ref<string | null>(null);
  const ultimaActualizacion = ref<Date | null>(null);

  let controladorActivo: AbortController | null = null;

  function sincronizarUrl(): void {
    const nueva = construirQueryPanel({ ...rango });
    if (serializarQueryCanonica(nueva) === serializarQueryCanonica(route.query)) return;
    void router.replace({ query: nueva as LocationQueryRaw });
  }

  async function cargar(): Promise<void> {
    if (controladorActivo) controladorActivo.abort();
    const controlador = new AbortController();
    controladorActivo = controlador;

    cargando.value = true;
    error.value = null;

    try {
      const resultado = await obtenerResumen(
        {
          desde: rango.desde || undefined,
          hasta: rango.hasta || undefined,
        },
        controlador.signal,
      );
      if (controladorActivo !== controlador) return;
      resumen.value = resultado;
      ultimaActualizacion.value = new Date();
    } catch (causa) {
      if (causa instanceof DOMException && causa.name === "AbortError") return;
      if (controladorActivo !== controlador) return;
      error.value =
        causa instanceof ErrorServicio
          ? causa.message
          : "No se pudo consultar el resumen operativo.";
    } finally {
      if (controladorActivo === controlador) {
        cargando.value = false;
      }
    }
  }

  function aplicarRango(desde: string, hasta: string): void {
    rango.desde = desde;
    rango.hasta = hasta;
    sincronizarUrl();
    void cargar();
  }

  function seleccionarDias(dias: number | null): void {
    if (dias === null) {
      aplicarRango("", "");
      return;
    }
    const { desde, hasta } = calcularRangoDias(dias);
    aplicarRango(desde, hasta);
  }

  function actualizarDesde(valor: string): void {
    const limpio = fechaIsoValida(valor);
    const hasta = limpio && rango.hasta && limpio > rango.hasta ? "" : rango.hasta;
    aplicarRango(limpio, hasta);
  }

  function actualizarHasta(valor: string): void {
    const limpio = fechaIsoValida(valor);
    const desde = limpio && rango.desde && limpio < rango.desde ? "" : rango.desde;
    aplicarRango(desde, limpio);
  }

  watch(
    () => route.query,
    (nuevaQuery) => {
      const estado = leerRangoPanelDesdeQuery(nuevaQuery);
      if (clavePanelQuery(estado) === clavePanelQuery({ ...rango })) return;
      rango.desde = estado.desde;
      rango.hasta = estado.hasta;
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
    rango,
    resumen,
    cargando,
    error,
    ultimaActualizacion,
    recargar: cargar,
    seleccionarDias,
    actualizarDesde,
    actualizarHasta,
  };
}
