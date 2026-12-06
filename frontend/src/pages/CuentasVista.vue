<script setup lang="ts">
import { AlertCircle, Check, Copy, Download, Lock, RefreshCw } from "lucide-vue-next";
import { computed, nextTick, ref } from "vue";
import { useRouter } from "vue-router";

import FiltrosCuentas from "@/components/cuentas/FiltrosCuentas.vue";
import TablaCuentas from "@/components/cuentas/TablaCuentas.vue";
import { usarCuentas } from "@/composables/usarCuentas";
import { usarPortapapeles } from "@/composables/usarPortapapeles";
import { usarSalud, type EstadoSaludServicio } from "@/composables/usarSalud";
import { descargarCsvCuentas, generarCsvCuentas } from "@/lib/csv";
import { formatearHoraActualizacion } from "@/lib/formato";

const router = useRouter();

const ESTADOS_SALUD: Record<EstadoSaludServicio, { etiqueta: string; clasePunto: string }> = {
  en_linea: { etiqueta: "En línea", clasePunto: "bg-success" },
  degradado: { etiqueta: "Sin conexión", clasePunto: "bg-destructive" },
  verificando: { etiqueta: "Verificando…", clasePunto: "bg-muted-foreground animate-pulse" },
};

const { estadoSalud, verificarSalud } = usarSalud();
const {
  filtros,
  limite,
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
} = usarCuentas();

const { copiado: csvCopiado, copiar: copiarCsv } = usarPortapapeles(2000);
const errorExportacion = ref<string | null>(null);

const indicadorSalud = computed(() => ESTADOS_SALUD[estadoSalud.value]);
const textoActualizacion = computed(() =>
  ultimaActualizacion.value
    ? `Actualizado ${formatearHoraActualizacion(ultimaActualizacion.value)}`
    : "",
);
const avisoExportacion = computed(
  () => errorExportacion.value ?? (csvCopiado.value ? "CSV copiado al portapapeles" : ""),
);

async function manejarActualizar(): Promise<void> {
  await Promise.all([recargar(), verificarSalud()]);
}

async function mostrarErrorExportacion(mensaje: string): Promise<void> {
  errorExportacion.value = null;
  await nextTick();
  errorExportacion.value = mensaje;
}

async function manejarCopiarCsv(): Promise<void> {
  if (cuentas.value.length === 0) return;
  errorExportacion.value = null;
  if (!(await copiarCsv(generarCsvCuentas(cuentas.value)))) {
    await mostrarErrorExportacion("No se pudo copiar al portapapeles.");
  }
}

async function manejarDescargarCsv(): Promise<void> {
  if (cuentas.value.length === 0) return;
  errorExportacion.value = null;
  try {
    descargarCsvCuentas(cuentas.value);
  } catch {
    await mostrarErrorExportacion("No se pudo descargar el archivo CSV.");
  }
}

function abrirCuenta(numeroCuenta: string): void {
  void router.push(`/cuentas/${encodeURIComponent(numeroCuenta)}`);
}
</script>

<template>
  <section class="space-y-4">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <div class="flex flex-wrap items-center gap-2">
          <span
            class="inline-flex items-center gap-1.5 rounded border border-border bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground"
          >
            <Lock class="h-3 w-3" aria-hidden="true" />
            <span>Solo lectura</span>
          </span>
          <span
            class="inline-flex items-center gap-1.5 rounded border border-border bg-card px-2 py-0.5 text-xs font-medium text-muted-foreground"
          >
            <span :class="['h-2 w-2 rounded-full', indicadorSalud.clasePunto]" aria-hidden="true" />
            <span>{{ indicadorSalud.etiqueta }}</span>
          </span>
        </div>
        <h1 class="mt-1.5 text-2xl font-semibold tracking-tight text-foreground">Cuentas</h1>
        <p class="text-sm text-muted-foreground">
          Cuentas de prueba del Banco, su titular, el sistema al que pertenecen y su saldo actual.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <span v-if="textoActualizacion" class="text-xs text-muted-foreground">
          {{ textoActualizacion }}
        </span>
        <button
          type="button"
          data-testid="actualizar-cuentas"
          class="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-accent"
          :disabled="cargando"
          @click="manejarActualizar"
        >
          <RefreshCw :class="['h-3.5 w-3.5', cargando && 'animate-spin']" aria-hidden="true" />
          <span>Actualizar</span>
        </button>
        <button
          type="button"
          data-testid="copiar-csv-cuentas"
          class="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-40"
          :disabled="cuentas.length === 0"
          @click="manejarCopiarCsv"
        >
          <Check v-if="csvCopiado" class="h-3.5 w-3.5 text-success" aria-hidden="true" />
          <Copy v-else class="h-3.5 w-3.5" aria-hidden="true" />
          <span>Copiar CSV</span>
        </button>
        <button
          type="button"
          data-testid="descargar-csv-cuentas"
          class="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-40"
          :disabled="cuentas.length === 0"
          @click="manejarDescargarCsv"
        >
          <Download class="h-3.5 w-3.5" aria-hidden="true" />
          <span>Descargar CSV</span>
        </button>
      </div>
    </header>

    <div
      role="status"
      aria-live="polite"
      class="text-xs"
      :class="errorExportacion ? 'text-destructive' : 'text-success'"
    >
      <span v-if="avisoExportacion">{{ avisoExportacion }}</span>
    </div>

    <div
      v-if="error"
      role="alert"
      class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive-border bg-destructive-muted px-4 py-3 text-sm text-destructive-muted-foreground"
    >
      <div class="flex items-center gap-2">
        <AlertCircle class="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{{ error }}</span>
      </div>
      <button
        type="button"
        data-testid="reintentar-cuentas"
        class="rounded-md border border-destructive-border bg-card px-3 py-1 text-xs font-medium text-foreground hover:bg-accent"
        @click="manejarActualizar"
      >
        Reintentar
      </button>
    </div>

    <div class="overflow-hidden rounded-lg border border-border bg-card shadow-sm">
      <FiltrosCuentas
        :filtros="filtros"
        :total="total"
        :hay-filtros-activos="hayFiltrosActivos"
        @actualizar-q="actualizarBusqueda"
        @actualizar-sistema="actualizarSistema"
        @actualizar-tipo="actualizarTipoCliente"
        @actualizar-estatus="actualizarEstatus"
        @limpiar="limpiarFiltros"
      />
      <TablaCuentas
        :cuentas="cuentas"
        :total="total"
        :limite="limite"
        :pagina-actual="paginaActual"
        :total-paginas="totalPaginas"
        :hay-pagina-anterior="hayPaginaAnterior"
        :hay-pagina-siguiente="hayPaginaSiguiente"
        :cargando="cargando"
        @seleccionar="abrirCuenta"
        @cambiar-limite="actualizarLimite"
        @anterior="irPaginaAnterior"
        @siguiente="irPaginaSiguiente"
      />
    </div>
  </section>
</template>
