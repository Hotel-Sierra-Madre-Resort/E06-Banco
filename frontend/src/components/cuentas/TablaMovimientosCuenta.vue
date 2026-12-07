<script setup lang="ts">
import { ChevronLeft, ChevronRight } from "lucide-vue-next";
import { RouterLink } from "vue-router";

import type { MovimientoCuenta } from "@/api/cuentas";
import {
  etiquetaOrigen,
  etiquetaTipoOperacion,
  formatearCargo,
  formatearFechaHoraTabla,
  formatearImporte,
} from "@/lib/formato";
import { TAMANOS_PAGINA, type TamanoPagina } from "@/lib/queryUrl";

defineProps<{
  movimientos: readonly MovimientoCuenta[];
  total: number;
  limite: TamanoPagina;
  paginaActual: number;
  totalPaginas: number;
  hayPaginaAnterior: boolean;
  hayPaginaSiguiente: boolean;
  cargando: boolean;
}>();

const emit = defineEmits<{
  "abrir-folio": [folio: string];
  "cambiar-limite": [limite: TamanoPagina];
  anterior: [];
  siguiente: [];
}>();
</script>

<template>
  <div class="overflow-hidden rounded-lg border border-border bg-card shadow-sm">
    <div class="flex flex-wrap items-center justify-between gap-2 px-4 pt-3.5 pb-2">
      <h2 class="text-sm font-semibold text-foreground">Movimientos</h2>
      <span class="text-xs text-muted-foreground">
        Clic en el folio → comprobante FR06-04
      </span>
    </div>

    <div v-if="movimientos.length === 0 && !cargando" class="px-4 py-12 text-center">
      <p class="text-sm font-medium text-foreground">Sin movimientos en este periodo</p>
      <p class="mt-1 text-xs text-muted-foreground">
        Amplía el rango de fechas o selecciona Todo para ver movimientos anteriores.
      </p>
    </div>

    <div v-else class="overflow-x-auto">
      <table class="w-full border-collapse text-sm">
        <thead>
          <tr class="border-y border-border bg-muted text-xs font-medium text-muted-foreground">
            <th class="px-3 py-2.5 text-left">Fecha</th>
            <th class="px-3 py-2.5 text-left">Folio</th>
            <th class="px-3 py-2.5 text-left">Operación</th>
            <th class="px-3 py-2.5 text-left">Concepto</th>
            <th class="px-3 py-2.5 text-left">Contraparte</th>
            <th class="px-3 py-2.5 text-left">Sistema</th>
            <th class="px-3 py-2.5 text-right">Cargo</th>
            <th class="px-3 py-2.5 text-right">Abono</th>
            <th class="px-3 py-2.5 text-right">Saldo</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="mov in movimientos"
            :key="`${mov.folio_operacion}-${mov.tipo_movimiento}`"
            class="border-b border-border last:border-b-0 hover:bg-accent/50"
          >
            <td class="px-3 py-2.5 text-xs whitespace-nowrap text-foreground cifra-tabular">
              {{ formatearFechaHoraTabla(mov.fecha_hora) }}
            </td>
            <td class="px-3 py-2.5 whitespace-nowrap">
              <button
                type="button"
                :data-testid="`folio-mov-${mov.folio_operacion}`"
                class="font-mono text-foreground underline decoration-border underline-offset-3 hover:decoration-foreground"
                @click="emit('abrir-folio', mov.folio_operacion)"
              >
                {{ mov.folio_operacion }}
              </button>
            </td>
            <td class="px-3 py-2.5 whitespace-nowrap">
              <span
                class="inline-block rounded border border-info-border bg-info-muted px-1.5 py-0.5 text-[11px] font-medium text-info-muted-foreground"
              >
                {{ etiquetaTipoOperacion(mov.tipo_operacion) }}
              </span>
            </td>
            <td class="px-3 py-2.5 text-foreground">{{ mov.concepto ?? "—" }}</td>
            <td class="px-3 py-2.5 whitespace-nowrap">
              <RouterLink
                v-if="mov.contraparte"
                :data-testid="`contraparte-${mov.contraparte}`"
                :to="`/cuentas/${encodeURIComponent(mov.contraparte)}`"
                class="font-mono text-foreground underline decoration-border underline-offset-3 hover:decoration-foreground"
              >
                {{ mov.contraparte }}
              </RouterLink>
              <span v-else class="text-muted-foreground">—</span>
            </td>
            <td class="px-3 py-2.5 text-xs font-medium text-foreground">
              {{ mov.sistema_solicitante ? etiquetaOrigen(mov.sistema_solicitante) : "—" }}
            </td>
            <td
              :data-testid="`cargo-${mov.folio_operacion}`"
              class="px-3 py-2.5 text-right text-destructive whitespace-nowrap cifra-tabular"
            >
              {{ mov.tipo_movimiento === "RETIRO" ? formatearCargo(mov.importe) : "" }}
            </td>
            <td class="px-3 py-2.5 text-right text-success whitespace-nowrap cifra-tabular">
              {{ mov.tipo_movimiento === "DEPOSITO" ? formatearImporte(mov.importe) : "" }}
            </td>
            <td class="px-3 py-2.5 text-right font-medium text-foreground whitespace-nowrap cifra-tabular">
              {{ formatearImporte(mov.saldo_resultante) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div
      class="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2.5 text-xs text-muted-foreground"
    >
      <span class="cifra-tabular">{{ total }} {{ total === 1 ? "movimiento" : "movimientos" }}</span>

      <div class="flex flex-wrap items-center gap-3">
        <label class="inline-flex items-center gap-1.5">
          <span>Por página:</span>
          <select
            :value="limite"
            aria-label="Movimientos por página"
            class="h-7 rounded border border-border bg-background px-1.5 text-xs text-foreground"
            @change="
              (e) =>
                emit('cambiar-limite', Number((e.target as HTMLSelectElement).value) as TamanoPagina)
            "
          >
            <option v-for="opcion in TAMANOS_PAGINA" :key="opcion" :value="opcion">
              {{ opcion }}
            </option>
          </select>
        </label>

        <span class="cifra-tabular">Página {{ paginaActual }} de {{ totalPaginas }}</span>

        <div class="flex items-center gap-1">
          <button
            type="button"
            class="inline-flex h-7 w-7 items-center justify-center rounded border border-border bg-background text-foreground disabled:opacity-40"
            aria-label="Página anterior"
            :disabled="!hayPaginaAnterior || cargando"
            @click="emit('anterior')"
          >
            <ChevronLeft class="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="inline-flex h-7 w-7 items-center justify-center rounded border border-border bg-background text-foreground disabled:opacity-40"
            aria-label="Página siguiente"
            :disabled="!hayPaginaSiguiente || cargando"
            @click="emit('siguiente')"
          >
            <ChevronRight class="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
