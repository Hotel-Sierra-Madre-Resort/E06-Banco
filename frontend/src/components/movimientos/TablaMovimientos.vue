<script setup lang="ts">
import { AlertCircle, ChevronLeft, ChevronRight, RefreshCw, SearchX } from "lucide-vue-next";
import { RouterLink } from "vue-router";

import type { MovimientoLibro } from "@/api/movimientos";
import {
  etiquetaOrigen,
  etiquetaTipoOperacion,
  formatearCargo,
  formatearFechaHoraTabla,
  formatearImporte,
} from "@/lib/formato";
import { TAMANOS_PAGINA, type TamanoPagina } from "@/lib/queryUrl";

defineProps<{
  movimientos: readonly MovimientoLibro[];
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
</script>

<template>
  <div class="overflow-hidden rounded-lg border border-border bg-card shadow-sm">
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
            <th scope="col" class="px-3.5 py-2.5 whitespace-nowrap">Fecha</th>
            <th scope="col" class="px-3.5 py-2.5 whitespace-nowrap">Folio</th>
            <th scope="col" class="px-3.5 py-2.5 whitespace-nowrap">Cuenta y titular</th>
            <th scope="col" class="px-3.5 py-2.5 whitespace-nowrap">Operación</th>
            <th scope="col" class="px-3.5 py-2.5 whitespace-nowrap">Concepto</th>
            <th scope="col" class="px-3.5 py-2.5 whitespace-nowrap">Sistema</th>
            <th scope="col" class="px-3.5 py-2.5 text-right whitespace-nowrap">Cargo</th>
            <th scope="col" class="px-3.5 py-2.5 text-right whitespace-nowrap">Abono</th>
            <th scope="col" class="px-3.5 py-2.5 text-right whitespace-nowrap">Saldo</th>
          </tr>
        </thead>

        <tbody v-if="cargando && movimientos.length === 0" class="divide-y divide-border">
          <tr v-for="fila in 5" :key="fila" class="animate-pulse">
            <td v-for="columna in 9" :key="columna" class="px-3.5 py-3">
              <div class="h-4 rounded bg-muted" />
            </td>
          </tr>
        </tbody>

        <tbody v-else-if="movimientos.length === 0">
          <tr>
            <td colspan="9" class="px-4 py-12 text-center">
              <div class="mx-auto flex max-w-sm flex-col items-center gap-2">
                <SearchX class="h-8 w-8 text-muted-foreground" aria-hidden="true" />
                <p class="text-sm font-medium text-foreground">
                  {{
                    hayFiltrosActivos
                      ? "No hay movimientos que coincidan"
                      : "Aún no hay movimientos registrados"
                  }}
                </p>
                <p class="text-xs text-muted-foreground">
                  {{
                    hayFiltrosActivos
                      ? "Ajusta la búsqueda o limpia los filtros activos para ver todo el libro."
                      : "Los cargos y abonos de las transacciones aprobadas aparecerán aquí."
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
            v-for="mov in movimientos"
            :key="`${mov.folio_operacion}-${mov.numero_cuenta}-${mov.tipo_movimiento}`"
            class="transition-colors hover:bg-accent/50"
          >
            <td class="cifra-tabular px-3.5 py-2.5 text-xs whitespace-nowrap text-muted-foreground">
              {{ formatearFechaHoraTabla(mov.fecha_hora) }}
            </td>
            <td class="px-3.5 py-2.5 whitespace-nowrap">
              <button
                type="button"
                :data-testid="`folio-mov-${mov.folio_operacion}-${mov.tipo_movimiento}`"
                class="font-mono text-xs font-medium text-foreground underline decoration-border underline-offset-3 hover:decoration-foreground"
                @click="emit('seleccionar', mov.folio_operacion)"
              >
                {{ mov.folio_operacion }}
              </button>
            </td>
            <td class="px-3.5 py-2.5">
              <RouterLink
                :data-testid="`cuenta-mov-${mov.numero_cuenta}`"
                :to="`/cuentas/${encodeURIComponent(mov.numero_cuenta)}`"
                class="font-mono text-xs font-medium text-foreground underline decoration-border underline-offset-3 hover:decoration-foreground"
              >
                {{ mov.numero_cuenta }}
              </RouterLink>
              <div class="max-w-[220px] truncate text-xs text-muted-foreground">
                {{ mov.titular }}
              </div>
            </td>
            <td class="px-3.5 py-2.5 whitespace-nowrap">
              <span
                class="inline-block rounded border border-info-border bg-info-muted px-1.5 py-0.5 text-[11px] font-medium text-info-muted-foreground"
              >
                {{ etiquetaTipoOperacion(mov.tipo_operacion) }}
              </span>
            </td>
            <td class="px-3.5 py-2.5 text-foreground">
              <div>{{ mov.concepto ?? "—" }}</div>
              <div v-if="mov.contraparte" class="mt-0.5 text-[11px] text-muted-foreground">
                Contraparte:
                <RouterLink
                  :to="`/cuentas/${encodeURIComponent(mov.contraparte)}`"
                  class="font-mono underline decoration-border underline-offset-2 hover:decoration-foreground"
                >
                  {{ mov.contraparte }}
                </RouterLink>
              </div>
            </td>
            <td class="px-3.5 py-2.5 whitespace-nowrap">
              <span
                v-if="mov.sistema_solicitante"
                class="inline-flex rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[11px] font-medium text-secondary-foreground"
              >
                {{ etiquetaOrigen(mov.sistema_solicitante) }}
              </span>
              <span v-else class="text-muted-foreground">—</span>
            </td>
            <td
              :data-testid="`cargo-${mov.folio_operacion}-${mov.tipo_movimiento}`"
              class="cifra-tabular px-3.5 py-2.5 text-right whitespace-nowrap text-destructive"
            >
              {{ mov.tipo_movimiento === "RETIRO" ? formatearCargo(mov.importe) : "" }}
            </td>
            <td class="cifra-tabular px-3.5 py-2.5 text-right whitespace-nowrap text-success">
              {{ mov.tipo_movimiento === "DEPOSITO" ? formatearImporte(mov.importe) : "" }}
            </td>
            <td
              class="cifra-tabular px-3.5 py-2.5 text-right font-medium whitespace-nowrap text-foreground"
            >
              {{ formatearImporte(mov.saldo_resultante) }}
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
        <template v-if="movimientos.length === 0">
          Mostrando 0 de {{ total }} (página {{ paginaActual }} de {{ totalPaginas }})
        </template>
        <template v-else>
          Mostrando {{ desplazamiento + 1 }}–{{ desplazamiento + movimientos.length }} de
          {{ total }} (página {{ paginaActual }} de {{ totalPaginas }})
        </template>
      </span>

      <div class="flex flex-wrap items-center gap-2">
        <label class="inline-flex items-center gap-1.5">
          <span>Por página</span>
          <select
            data-testid="selector-limite"
            aria-label="Movimientos por página"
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
