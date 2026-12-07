<script setup lang="ts">
import type { ResumenPorSistema } from "@/api/resumen";
import type { OrigenTransaccion } from "@/api/transacciones";
import {
  NOMBRES_SISTEMAS,
  formatearFechaHoraTabla,
  formatearFechaRelativa,
  formatearImporte,
} from "@/lib/formato";

defineProps<{
  sistemas: readonly ResumenPorSistema[];
}>();

const emit = defineEmits<{
  seleccionar: [fila: ResumenPorSistema];
}>();

function porcentajeRechazo(fila: ResumenPorSistema): number {
  if (fila.total <= 0) return 0;
  return (fila.rechazadas / fila.total) * 100;
}

function descripcionSistema(sistema: OrigenTransaccion | null): string {
  if (sistema === null) return "Solicitudes R06 sin sistema válido";
  if (sistema === "BCO") return `${NOMBRES_SISTEMAS.BCO} · ajustes`;
  return NOMBRES_SISTEMAS[sistema];
}
</script>

<template>
  <div class="overflow-hidden rounded-lg border border-border bg-card shadow-sm">
    <div class="flex flex-wrap items-center justify-between gap-2 px-4 pt-3.5 pb-2">
      <h2 class="text-sm font-semibold text-foreground">Integración por sistema</h2>
      <span class="text-xs text-muted-foreground">Clic en un sistema → bitácora filtrada</span>
    </div>
    <div class="overflow-x-auto">
      <table class="w-full border-collapse text-sm">
        <thead>
          <tr class="border-y border-border bg-muted text-xs font-medium text-muted-foreground">
            <th class="px-3 py-2 text-left">Sistema</th>
            <th class="px-3 py-2 text-right">Transacciones</th>
            <th class="px-3 py-2 text-right">Aprobadas</th>
            <th class="px-3 py-2 text-right">Rechazadas</th>
            <th class="px-3 py-2 text-left">% rechazo</th>
            <th class="px-3 py-2 text-left">Código frecuente</th>
            <th class="px-3 py-2 text-right">Importe aprobado</th>
            <th class="px-3 py-2 text-left">Última actividad</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="fila in sistemas"
            :key="fila.sistema_solicitante ?? 'SIN_SISTEMA'"
            :data-testid="`fila-sistema-${fila.sistema_solicitante ?? 'null'}`"
            class="cursor-pointer border-b border-border transition-colors last:border-b-0 hover:bg-accent"
            tabindex="0"
            @click="emit('seleccionar', fila)"
            @keydown.enter.prevent="emit('seleccionar', fila)"
          >
            <td class="px-3 py-2.5">
              <div class="font-semibold text-foreground">
                {{ fila.sistema_solicitante ?? "Sin sistema" }}
              </div>
              <div class="text-xs text-muted-foreground">
                {{ descripcionSistema(fila.sistema_solicitante) }}
              </div>
            </td>
            <td class="px-3 py-2.5 text-right cifra-tabular">{{ fila.total }}</td>
            <td class="px-3 py-2.5 text-right text-success cifra-tabular">
              {{ fila.aprobadas }}
            </td>
            <td class="px-3 py-2.5 text-right text-destructive cifra-tabular">
              {{ fila.rechazadas }}
            </td>
            <td class="px-3 py-2.5">
              <template v-if="fila.total > 0">
                <span
                  class="mr-2 inline-block h-1.5 w-20 overflow-hidden rounded-full bg-muted align-middle"
                >
                  <span
                    class="block h-full bg-destructive"
                    :style="{ width: `${porcentajeRechazo(fila)}%` }"
                  />
                </span>
                <span class="cifra-tabular">{{ porcentajeRechazo(fila).toFixed(0) }} %</span>
              </template>
              <span v-else class="text-xs text-muted-foreground">—</span>
            </td>
            <td class="px-3 py-2.5">
              <span
                v-if="fila.codigo_rechazo_frecuente"
                class="inline-block rounded border border-destructive-border bg-destructive-muted px-1.5 py-0.5 font-mono text-xs font-medium text-destructive-muted-foreground"
              >
                {{ fila.codigo_rechazo_frecuente }}
              </span>
              <span v-else class="text-xs text-muted-foreground">—</span>
            </td>
            <td class="px-3 py-2.5 text-right cifra-tabular">
              {{ formatearImporte(fila.importe_aprobado) }}
            </td>
            <td
              class="px-3 py-2.5 text-xs"
              :class="fila.ultima_actividad ? 'text-foreground' : 'text-muted-foreground'"
              :title="
                fila.ultima_actividad
                  ? `${formatearFechaHoraTabla(fila.ultima_actividad)} (Hermosillo)`
                  : undefined
              "
            >
              {{
                fila.ultima_actividad
                  ? formatearFechaRelativa(fila.ultima_actividad)
                  : "Sin actividad"
              }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
