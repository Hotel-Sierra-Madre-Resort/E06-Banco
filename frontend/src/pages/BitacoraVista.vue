<script setup lang="ts">
import { Check, Copy, FileDown, Lock } from "lucide-vue-next";
import { nextTick, onScopeDispose, ref } from "vue";

import FiltrosBitacora from "@/components/bitacora/FiltrosBitacora.vue";
import ModalComprobante from "@/components/bitacora/ModalComprobante.vue";
import TablaTransacciones from "@/components/bitacora/TablaTransacciones.vue";
import { LIMITE_POR_PAGINA, usarTransacciones } from "@/composables/usarTransacciones";
import { copiarAlPortapapeles, generarCsvTransacciones } from "@/lib/csv";

const {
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
  recargar,
  limpiarFiltros,
  irPaginaAnterior,
  irPaginaSiguiente,
} = usarTransacciones();

const csvCopiado = ref(false);
const errorExportacion = ref<string | null>(null);
const folioSeleccionado = ref<string | null>(null);
let disparadorPrevio: HTMLElement | null = null;
let temporizadorCopiado: ReturnType<typeof setTimeout> | null = null;

function limpiarTemporizadorCopiado(): void {
  if (temporizadorCopiado !== null) {
    clearTimeout(temporizadorCopiado);
    temporizadorCopiado = null;
  }
}

async function manejarCopiarCsv(): Promise<void> {
  if (transacciones.value.length === 0) return;

  errorExportacion.value = null;
  try {
    await copiarAlPortapapeles(generarCsvTransacciones(transacciones.value));
    csvCopiado.value = true;
    limpiarTemporizadorCopiado();
    temporizadorCopiado = setTimeout(() => {
      csvCopiado.value = false;
      temporizadorCopiado = null;
    }, 2000);
  } catch {
    csvCopiado.value = false;
    errorExportacion.value = "No se pudo copiar al portapapeles.";
  }
}

async function manejarExportarPdf(): Promise<void> {
  if (transacciones.value.length === 0) return;

  errorExportacion.value = null;
  try {
    const { exportarBitacoraPdf } = await import("@/lib/pdf");
    exportarBitacoraPdf(transacciones.value, filtros);
  } catch {
    errorExportacion.value = "No se pudo generar el PDF del listado.";
  }
}

function manejarSeleccion(folioOperacion: string): void {
  disparadorPrevio =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  folioSeleccionado.value = folioOperacion;
}

async function manejarCerrarModal(): Promise<void> {
  folioSeleccionado.value = null;
  const elemento = disparadorPrevio;
  disparadorPrevio = null;
  if (elemento) {
    await nextTick();
    elemento.focus();
  }
}

onScopeDispose(() => {
  limpiarTemporizadorCopiado();
});
</script>

<template>
  <section class="space-y-5">
    <header class="space-y-1.5">
      <div
        class="inline-flex items-center gap-1.5 rounded-sm border border-border bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground"
      >
        <Lock class="h-3 w-3" aria-hidden="true" />
        <span>Solo lectura</span>
      </div>
      <h1 class="text-2xl leading-8 font-semibold tracking-[-0.02em] text-foreground">
        Transacciones
      </h1>
      <p class="text-sm text-muted-foreground">
        Todas las operaciones recibidas, aprobadas o rechazadas, con su comprobante y sus
        movimientos.
      </p>
    </header>

    <FiltrosBitacora
      :filtros="filtros"
      :total="total"
      :cargando="cargando"
      :hay-filtros-activos="hayFiltrosActivos"
      @actualizar:q="actualizarBusqueda"
      @actualizar:estatus="actualizarEstatus"
      @actualizar:tipo-operacion="actualizarTipoOperacion"
      @actualizar:sistema-solicitante="actualizarSistemaSolicitante"
      @limpiar="limpiarFiltros"
    >
      <template #acciones>
        <div class="flex items-center gap-2">
          <button
            type="button"
            data-testid="boton-copiar-csv"
            :disabled="cargando || transacciones.length === 0"
            class="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
            @click="manejarCopiarCsv"
          >
            <Check v-if="csvCopiado" class="h-3.5 w-3.5 text-success" aria-hidden="true" />
            <Copy v-else class="h-3.5 w-3.5" aria-hidden="true" />
            <span>{{ csvCopiado ? "Copiado" : "Copiar CSV" }}</span>
          </button>

          <button
            type="button"
            data-testid="boton-exportar-pdf"
            :disabled="cargando || transacciones.length === 0"
            class="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            @click="manejarExportarPdf"
          >
            <FileDown class="h-3.5 w-3.5" aria-hidden="true" />
            <span>Exportar PDF</span>
          </button>
        </div>
      </template>
    </FiltrosBitacora>

    <p
      v-if="errorExportacion"
      role="status"
      data-testid="error-exportacion"
      class="text-xs font-medium text-destructive-muted-foreground"
    >
      {{ errorExportacion }}
    </p>

    <TablaTransacciones
      :transacciones="transacciones"
      :total="total"
      :limite="LIMITE_POR_PAGINA"
      :desplazamiento="desplazamiento"
      :cargando="cargando"
      :error="error"
      :hay-filtros-activos="hayFiltrosActivos"
      :pagina-actual="paginaActual"
      :total-paginas="totalPaginas"
      :hay-pagina-anterior="hayPaginaAnterior"
      :hay-pagina-siguiente="hayPaginaSiguiente"
      @seleccionar="manejarSeleccion"
      @reintentar="recargar"
      @limpiar-filtros="limpiarFiltros"
      @pagina-anterior="irPaginaAnterior"
      @pagina-siguiente="irPaginaSiguiente"
    />

    <ModalComprobante :folio-operacion="folioSeleccionado" @cerrar="manejarCerrarModal" />
  </section>
</template>
