<script setup lang="ts">
import {
  AlertCircle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  RefreshCw,
  SearchX,
} from "lucide-vue-next";

import { computed } from "vue";

import type { ResumenTransaccion } from "@/api/transacciones";
import { usarPortapapeles } from "@/composables/usarPortapapeles";
import { TAMANOS_PAGINA, type TamanoPagina } from "@/lib/queryUrl";
import {
  etiquetaEstatus,
  etiquetaOrigen,
  etiquetaTipoOperacion,
  formatearFechaHoraTabla,
  formatearImporte,
} from "@/lib/formato";

defineProps<{
  transacciones: ResumenTransaccion[];
  total: number;
  limite: TamanoPagina;
  desplazamiento: number;
  cargando: boolean;
  error: string | null;
  hayFiltrosActivos: boolean;
  paginaActual: number;
  totalPaginas: number;
  hayPaginaAnterior: boolean;
  hayPaginaSiguiente: boolean;
}>();

const emit = defineEmits<{
  seleccionar: [folioOperacion: string];
  reintentar: [];
  limpiarFiltros: [];
  paginaAnterior: [];
  paginaSiguiente: [];
  actualizarLimite: [limite: TamanoPagina];
}>();

const {
  copiado: folioCopiado,
  fallido: folioFallido,
  copiar: copiarFolio,
} = usarPortapapeles(1500);

const avisoCopia = computed(() => {
  if (folioCopiado.value) return `Folio ${folioCopiado.value} copiado`;
  if (folioFallido.value) return `No se pudo copiar el folio ${folioFallido.value}`;
  return "";
});
</script>

<template>
  <div class="overflow-hidden rounded-lg border border-border bg-card shadow-sm">
    <p class="sr-only" role="status" data-testid="aviso-copia-folio">
      {{ avisoCopia }}
    </p>
    <div
      v-if="error"
      role="alert"
      class="flex flex-col items-start justify-between gap-3 border-b border-destructive-border bg-destructive-muted px-4 py-3 text-destructive-muted-foreground sm:flex-row sm:items-center"
    >
      <div class="flex items-start gap-2.5 text-sm">
        <AlertCircle class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{{ error }}</span>
      </div>
      <button
        type="button"
        data-testid="boton-reintentar"
        class="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-destructive-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent"
        @click="emit('reintentar')"
      >
        <RefreshCw class="h-3.5 w-3.5" aria-hidden="true" />
        <span>Reintentar</span>
      </button>
    </div>

    <div class="overflow-x-auto">
      <table class="w-full border-collapse text-left text-[13px]">
        <thead>
          <tr class="border-b border-border bg-muted/50 text-xs font-medium text-muted-foreground">
            <th scope="col" class="px-3.5 py-2.5 whitespace-nowrap">Folio de operación</th>
            <th scope="col" class="px-3.5 py-2.5 whitespace-nowrap">Folio de solicitud</th>
            <th scope="col" class="px-3.5 py-2.5 whitespace-nowrap">Sistema</th>
            <th scope="col" class="px-3.5 py-2.5 whitespace-nowrap">Tipo</th>
            <th scope="col" class="px-3.5 py-2.5 whitespace-nowrap">Origen</th>
            <th scope="col" class="px-3.5 py-2.5 whitespace-nowrap">Destino</th>
            <th scope="col" class="px-3.5 py-2.5 text-right whitespace-nowrap">Importe</th>
            <th scope="col" class="px-3.5 py-2.5 whitespace-nowrap">Estatus</th>
            <th scope="col" class="px-3.5 py-2.5 whitespace-nowrap">Fecha</th>
            <th scope="col" class="px-3.5 py-2.5 text-right whitespace-nowrap">
              <span class="sr-only">Detalle</span>
            </th>
          </tr>
        </thead>

        <tbody v-if="cargando && transacciones.length === 0" class="divide-y divide-border">
          <tr v-for="fila in 5" :key="fila" class="animate-pulse">
            <td v-for="columna in 10" :key="columna" class="px-3.5 py-3">
              <div class="h-4 rounded bg-muted" />
            </td>
          </tr>
        </tbody>

        <tbody v-else-if="transacciones.length === 0">
          <tr>
            <td colspan="10" class="px-4 py-12 text-center">
              <div class="mx-auto flex max-w-sm flex-col items-center gap-2">
                <SearchX class="h-8 w-8 text-muted-foreground" aria-hidden="true" />
                <p class="text-sm font-medium text-foreground">
                  {{
                    hayFiltrosActivos
                      ? "No hay transacciones que coincidan"
                      : "Aún no hay transacciones registradas"
                  }}
                </p>
                <p class="text-xs text-muted-foreground">
                  {{
                    hayFiltrosActivos
                      ? "Ajusta la búsqueda o limpia los filtros activos para ver todo el historial."
                      : "Las operaciones procesadas en POST /api/transacciones aparecerán aquí."
                  }}
                </p>
                <button
                  v-if="hayFiltrosActivos"
                  type="button"
                  data-testid="boton-limpiar-filtros"
                  class="mt-2 inline-flex h-8 items-center rounded-md border border-border bg-secondary px-3 text-xs font-medium text-secondary-foreground transition-colors hover:bg-accent"
                  @click="emit('limpiarFiltros')"
                >
                  Limpiar filtros
                </button>
              </div>
            </td>
          </tr>
        </tbody>

        <tbody v-else class="divide-y divide-border">
          <tr
            v-for="item in transacciones"
            :key="item.folio_operacion"
            tabindex="0"
            class="cursor-pointer transition-colors hover:bg-accent/60 focus-visible:bg-accent/60"
            @click="emit('seleccionar', item.folio_operacion)"
            @keydown.enter.self="emit('seleccionar', item.folio_operacion)"
          >
            <td class="px-3.5 py-2.5 font-mono text-xs font-medium whitespace-nowrap text-foreground">
              <div class="inline-flex items-center gap-1.5">
                <span>{{ item.folio_operacion }}</span>
                <button
                  type="button"
                  :data-testid="`copiar-folio-${item.folio_operacion}`"
                  :aria-label="`Copiar folio ${item.folio_operacion}`"
                  class="inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                  @click.stop="copiarFolio(item.folio_operacion, item.folio_operacion)"
                >
                  <Check
                    v-if="folioCopiado === item.folio_operacion"
                    class="h-3.5 w-3.5 text-success"
                    aria-hidden="true"
                  />
                  <AlertCircle
                    v-else-if="folioFallido === item.folio_operacion"
                    class="h-3.5 w-3.5 text-destructive"
                    aria-hidden="true"
                  />
                  <Copy v-else class="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </td>
            <td class="px-3.5 py-2.5 font-mono text-xs whitespace-nowrap text-muted-foreground">
              {{ item.folio_solicitud ?? "—" }}
            </td>
            <td class="px-3.5 py-2.5 whitespace-nowrap">
              <span
                v-if="item.sistema_solicitante"
                class="inline-flex rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[11px] font-medium text-secondary-foreground"
              >
                {{ etiquetaOrigen(item.sistema_solicitante) }}
              </span>
              <span v-else class="text-muted-foreground">—</span>
            </td>
            <td class="px-3.5 py-2.5 whitespace-nowrap text-foreground">
              {{ etiquetaTipoOperacion(item.tipo_operacion) }}
            </td>
            <td class="px-3.5 py-2.5 font-mono text-xs whitespace-nowrap text-foreground">
              {{ item.cuenta_origen ?? "—" }}
            </td>
            <td class="px-3.5 py-2.5 font-mono text-xs whitespace-nowrap text-muted-foreground">
              {{ item.cuenta_destino ?? "—" }}
            </td>
            <td class="cifra-tabular px-3.5 py-2.5 text-right font-medium whitespace-nowrap text-foreground">
              {{ formatearImporte(item.importe) }}
            </td>
            <td class="px-3.5 py-2.5 whitespace-nowrap">
              <span
                v-if="item.estatus === 'APROBADA'"
                class="inline-flex items-center rounded-full border border-success-border bg-success-muted px-2 py-0.5 text-xs font-medium text-success-muted-foreground"
              >
                {{ etiquetaEstatus(item.estatus) }}
              </span>
              <span
                v-else
                class="inline-flex items-center rounded-full border border-destructive-border bg-destructive-muted px-2 py-0.5 text-xs font-medium text-destructive-muted-foreground"
              >
                {{
                  item.codigo_rechazo
                    ? `${etiquetaEstatus(item.estatus)} · ${item.codigo_rechazo}`
                    : etiquetaEstatus(item.estatus)
                }}
              </span>
            </td>
            <td class="px-3.5 py-2.5 text-xs whitespace-nowrap text-muted-foreground">
              {{ formatearFechaHoraTabla(item.fecha_hora) }}
            </td>
            <td class="px-3.5 py-2.5 text-right whitespace-nowrap">
              <button
                type="button"
                class="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                :aria-label="`Ver detalle de ${item.folio_operacion}`"
                @click.stop="emit('seleccionar', item.folio_operacion)"
              >
                <Eye class="h-4 w-4" aria-hidden="true" />
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div
      v-if="total > 0"
      class="flex flex-wrap items-center justify-between gap-2.5 border-t border-border px-4 py-2.5 text-xs text-muted-foreground"
    >
      <span data-testid="resumen-paginacion">
        <template v-if="transacciones.length === 0">
          Mostrando 0 de {{ total }} (página {{ paginaActual }} de {{ totalPaginas }})
        </template>
        <template v-else>
          Mostrando {{ desplazamiento + 1 }}–{{ desplazamiento + transacciones.length }} de
          {{ total }} (página {{ paginaActual }} de {{ totalPaginas }})
        </template>
      </span>

      <div class="flex flex-wrap items-center gap-2">
        <label class="inline-flex items-center gap-1.5">
          <span>Por página</span>
          <select
            data-testid="selector-limite"
            aria-label="Registros por página"
            :value="limite"
            :disabled="cargando"
            class="h-8 rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground focus:border-ring focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
            @change="
              emit(
                'actualizarLimite',
                Number(($event.target as HTMLSelectElement).value) as TamanoPagina,
              )
            "
          >
            <option v-for="opcion in TAMANOS_PAGINA" :key="opcion" :value="opcion">
              {{ opcion }}
            </option>
          </select>
        </label>

        <button
          type="button"
          data-testid="paginacion-anterior"
          :disabled="!hayPaginaAnterior || cargando"
          class="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-background px-2.5 font-medium text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
          @click="emit('paginaAnterior')"
        >
          <ChevronLeft class="h-3.5 w-3.5" aria-hidden="true" />
          <span>Anterior</span>
        </button>

        <button
          type="button"
          data-testid="paginacion-siguiente"
          :disabled="!hayPaginaSiguiente || cargando"
          class="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-background px-2.5 font-medium text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
          @click="emit('paginaSiguiente')"
        >
          <span>Siguiente</span>
          <ChevronRight class="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  </div>
</template>
