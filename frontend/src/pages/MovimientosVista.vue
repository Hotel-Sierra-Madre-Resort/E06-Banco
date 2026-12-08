<script setup lang="ts">
import { Download, FileDown, RefreshCw } from "lucide-vue-next";
import { computed, nextTick, ref } from "vue";

import ModalComprobante from "@/components/bitacora/ModalComprobante.vue";
import InsigniasVista from "@/components/layout/InsigniasVista.vue";
import FiltrosMovimientos from "@/components/movimientos/FiltrosMovimientos.vue";
import TablaMovimientos from "@/components/movimientos/TablaMovimientos.vue";
import { usarMovimientos } from "@/composables/usarMovimientos";
import { usarSalud } from "@/composables/usarSalud";
import { descargarCsvMovimientos } from "@/lib/csv";
import { formatearHoraActualizacion } from "@/lib/formato";

const { estadoSalud, verificarSalud } = usarSalud();

const {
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
} = usarMovimientos();

let disparadorPrevio: HTMLElement | null = null;
const errorExportacion = ref<string | null>(null);

const textoActualizacion = computed(() =>
  ultimaActualizacion.value
    ? `Actualizado ${formatearHoraActualizacion(ultimaActualizacion.value)}`
    : "",
);

async function manejarActualizarTodo(): Promise<void> {
  await Promise.all([recargar(), verificarSalud()]);
}

async function mostrarErrorExportacion(mensaje: string): Promise<void> {
  errorExportacion.value = null;
  await nextTick();
  errorExportacion.value = mensaje;
}

async function manejarDescargarCsv(): Promise<void> {
  if (movimientos.value.length === 0) return;

  errorExportacion.value = null;
  try {
    descargarCsvMovimientos(movimientos.value);
  } catch {
    await mostrarErrorExportacion("No se pudo descargar el archivo CSV.");
  }
}

async function manejarExportarPdf(): Promise<void> {
  if (movimientos.value.length === 0) return;

  errorExportacion.value = null;
  try {
    const { exportarMovimientosPdf } = await import("@/lib/pdf");
    exportarMovimientosPdf(movimientos.value, filtrosAplicados.value, new Date(), {
      total: total.value,
      paginaActual: paginaActual.value,
      totalPaginas: totalPaginas.value,
    });
  } catch {
    await mostrarErrorExportacion("No se pudo generar el PDF del libro de movimientos.");
  }
}

function manejarSeleccion(folioOperacion: string): void {
  disparadorPrevio =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  seleccionarFolioUrl(folioOperacion);
}

async function manejarCerrarModal(): Promise<void> {
  seleccionarFolioUrl(null);
  const elemento = disparadorPrevio;
  disparadorPrevio = null;
  if (elemento) {
    await nextTick();
    elemento.focus();
  }
}
</script>

<template>
  <section class="space-y-5">
    <header class="space-y-1.5">
      <InsigniasVista :estado-salud="estadoSalud" />

      <h1 class="text-2xl leading-8 font-semibold tracking-[-0.02em] text-foreground">
        Movimientos
      </h1>
      <p class="text-sm text-muted-foreground">
        Libro global de cargos y abonos de todas las cuentas, con saldo resultante por operación.
      </p>
    </header>

    <FiltrosMovimientos
      :filtros="filtros"
      :total="total"
      :cargando="cargando"
      :hay-filtros-activos="hayFiltrosActivos"
      @actualizar:q="actualizarBusqueda"
      @actualizar:numero-cuenta="actualizarNumeroCuenta"
      @actualizar:tipo-movimiento="actualizarTipoMovimiento"
      @actualizar:tipo-operacion="actualizarTipoOperacion"
      @actualizar:sistema-solicitante="actualizarSistemaSolicitante"
      @actualizar:desde="actualizarDesde"
      @actualizar:hasta="actualizarHasta"
      @limpiar="limpiarFiltros"
    >
      <template #acciones>
        <div class="flex flex-wrap items-center gap-2">
          <span
            v-if="textoActualizacion"
            data-testid="ultima-actualizacion"
            class="text-xs text-muted-foreground"
          >
            {{ textoActualizacion }}
          </span>

          <button
            type="button"
            data-testid="boton-actualizar"
            :disabled="cargando"
            class="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
            @click="manejarActualizarTodo"
          >
            <RefreshCw
              :class="['h-3.5 w-3.5', cargando ? 'animate-spin' : '']"
              aria-hidden="true"
            />
            <span>Actualizar</span>
          </button>

          <button
            type="button"
            data-testid="boton-descargar-csv"
            :disabled="cargando || movimientos.length === 0"
            class="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
            @click="manejarDescargarCsv"
          >
            <Download class="h-3.5 w-3.5" aria-hidden="true" />
            <span>Descargar CSV</span>
          </button>

          <button
            type="button"
            data-testid="boton-exportar-pdf"
            :disabled="cargando || movimientos.length === 0"
            class="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            @click="manejarExportarPdf"
          >
            <FileDown class="h-3.5 w-3.5" aria-hidden="true" />
            <span>Exportar PDF</span>
          </button>
        </div>
      </template>
    </FiltrosMovimientos>

    <p class="sr-only" role="status" data-testid="aviso-exportacion">
      {{ errorExportacion ?? "" }}
    </p>

    <p
      v-if="errorExportacion"
      aria-hidden="true"
      data-testid="error-exportacion"
      class="text-xs font-medium text-destructive-muted-foreground"
    >
      {{ errorExportacion }}
    </p>

    <TablaMovimientos
      :movimientos="movimientos"
      :total="total"
      :limite="limite"
      :desplazamiento="desplazamientoAplicado"
      :cargando="cargando"
      :error="error"
      :hay-filtros-activos="hayFiltrosActivos"
      :pagina-actual="paginaActual"
      :total-paginas="totalPaginas"
      :hay-pagina-anterior="hayPaginaAnterior"
      :hay-pagina-siguiente="hayPaginaSiguiente"
      @seleccionar="manejarSeleccion"
      @reintentar="manejarActualizarTodo"
      @limpiar-filtros="limpiarFiltros"
      @pagina-anterior="irPaginaAnterior"
      @pagina-siguiente="irPaginaSiguiente"
      @actualizar-limite="actualizarLimite"
    />

    <ModalComprobante :folio-operacion="folioUrl" @cerrar="manejarCerrarModal" />
  </section>
</template>
