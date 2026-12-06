<script setup lang="ts">
import { Check, ChevronLeft, ChevronRight, Copy } from "lucide-vue-next";

import type { ResumenCuenta } from "@/api/cuentas";
import { usarPortapapeles } from "@/composables/usarPortapapeles";
import { UMBRAL_SALDO_BAJO, formatearFechaHoraTabla, formatearImporte } from "@/lib/formato";
import { TAMANOS_PAGINA, type TamanoPagina } from "@/lib/queryBitacora";

defineProps<{
  cuentas: readonly ResumenCuenta[];
  total: number;
  limite: TamanoPagina;
  paginaActual: number;
  totalPaginas: number;
  hayPaginaAnterior: boolean;
  hayPaginaSiguiente: boolean;
  cargando: boolean;
}>();

const emit = defineEmits<{
  seleccionar: [numeroCuenta: string];
  "cambiar-limite": [limite: TamanoPagina];
  anterior: [];
  siguiente: [];
}>();

const { copiado: numeroCopiado, copiar: copiarNumero } = usarPortapapeles(1500);
</script>

<template>
  <div>
    <div v-if="cuentas.length === 0 && !cargando" class="px-4 py-12 text-center">
      <p class="text-sm font-medium text-foreground">No se encontraron cuentas</p>
      <p class="mt-1 text-xs text-muted-foreground">
        Prueba ajustando o limpiando los filtros aplicados.
      </p>
    </div>

    <div v-else class="overflow-x-auto">
      <table class="w-full border-collapse text-sm">
        <thead>
          <tr class="border-b border-border bg-muted text-xs font-medium text-muted-foreground">
            <th class="px-3 py-2.5 text-left">Número</th>
            <th class="px-3 py-2.5 text-left">Titular</th>
            <th class="px-3 py-2.5 text-left">Tipo</th>
            <th class="px-3 py-2.5 text-left">Sistema</th>
            <th class="px-3 py-2.5 text-left">Estatus</th>
            <th class="px-3 py-2.5 text-right">Saldo</th>
            <th class="px-3 py-2.5 text-left">Último movimiento</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="cuenta in cuentas"
            :key="cuenta.numero_cuenta"
            :data-testid="`fila-cuenta-${cuenta.numero_cuenta}`"
            class="cursor-pointer border-b border-border transition-colors last:border-b-0 hover:bg-accent"
            tabindex="0"
            @click="emit('seleccionar', cuenta.numero_cuenta)"
            @keydown.enter.prevent="emit('seleccionar', cuenta.numero_cuenta)"
          >
            <td class="px-3 py-2.5 whitespace-nowrap">
              <div class="inline-flex items-center gap-1.5">
                <span class="font-mono text-foreground cifra-tabular">{{ cuenta.numero_cuenta }}</span>
                <button
                  type="button"
                  :data-testid="`copiar-cuenta-${cuenta.numero_cuenta}`"
                  class="inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-secondary hover:text-foreground"
                  :aria-label="`Copiar número de cuenta ${cuenta.numero_cuenta}`"
                  @click.stop="void copiarNumero(cuenta.numero_cuenta, cuenta.numero_cuenta)"
                >
                  <Check
                    v-if="numeroCopiado === cuenta.numero_cuenta"
                    class="h-3.5 w-3.5 text-success"
                    aria-hidden="true"
                  />
                  <Copy v-else class="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </td>
            <td class="px-3 py-2.5 text-foreground">{{ cuenta.titular }}</td>
            <td class="px-3 py-2.5">
              <span
                :class="[
                  'inline-block rounded border px-1.5 py-0.5 text-[11px] font-medium',
                  cuenta.tipo_cliente === 'COMERCIAL'
                    ? 'border-info-border bg-info-muted text-info-muted-foreground'
                    : 'border-border bg-secondary text-muted-foreground',
                ]"
              >
                {{ cuenta.tipo_cliente }}
              </span>
            </td>
            <td class="px-3 py-2.5">
              <span v-if="cuenta.sistema" class="font-semibold text-foreground">
                {{ cuenta.sistema }}
              </span>
              <span v-else class="text-xs text-muted-foreground">Común</span>
            </td>
            <td class="px-3 py-2.5">
              <span
                :data-testid="`estatus-${cuenta.numero_cuenta}`"
                :class="[
                  'inline-block rounded border px-1.5 py-0.5 text-[11px] font-medium',
                  cuenta.estatus === 'ACTIVA'
                    ? 'border-success-border bg-success-muted text-success-muted-foreground'
                    : 'border-destructive-border bg-destructive-muted text-destructive-muted-foreground',
                ]"
              >
                {{ cuenta.estatus }}
              </span>
            </td>
            <td class="px-3 py-2.5 text-right whitespace-nowrap cifra-tabular">
              <span class="font-medium text-foreground">{{ formatearImporte(cuenta.saldo) }}</span>
              <span
                v-if="cuenta.saldo < UMBRAL_SALDO_BAJO"
                :data-testid="`saldo-bajo-${cuenta.numero_cuenta}`"
                title="Menor a $1,000.00: probable R03"
                class="ml-1.5 inline-block rounded border border-warning-border bg-warning-muted px-1.5 py-0.5 text-[11px] font-medium text-warning-muted-foreground"
              >
                Saldo bajo
              </span>
            </td>
            <td
              class="px-3 py-2.5 text-xs whitespace-nowrap"
              :class="cuenta.ultimo_movimiento ? 'text-foreground' : 'text-muted-foreground'"
            >
              {{ formatearFechaHoraTabla(cuenta.ultimo_movimiento) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div
      class="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2.5 text-xs text-muted-foreground"
    >
      <span>Clic en una cuenta → estado de cuenta</span>

      <div class="flex flex-wrap items-center gap-3">
        <label class="inline-flex items-center gap-1.5">
          <span>Por página:</span>
          <select
            :value="limite"
            aria-label="Cuentas por página"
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

        <span class="cifra-tabular">
          Página {{ paginaActual }} de {{ totalPaginas }} · {{ total }} total
        </span>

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
