<script setup lang="ts">
import { Check, Copy } from "lucide-vue-next";
import { RouterLink } from "vue-router";

import type { DetalleCuenta } from "@/api/cuentas";
import { usarPortapapeles } from "@/composables/usarPortapapeles";
import {
  NOMBRES_SISTEMAS,
  formatearFechaCalendario,
  formatearFechaHoraTabla,
  formatearImporte,
} from "@/lib/formato";

defineProps<{
  cuenta: DetalleCuenta;
}>();

const { copiado: numeroCopiado, copiar: copiarNumero } = usarPortapapeles(1500);
</script>

<template>
  <div class="grid gap-4 rounded-lg border border-border bg-card p-5 shadow-sm md:grid-cols-[1fr_auto]">
    <div>
      <div class="flex items-center gap-2">
        <span class="font-mono text-lg font-semibold text-foreground cifra-tabular">
          {{ cuenta.numero_cuenta }}
        </span>
        <button
          type="button"
          class="inline-flex h-7 w-7 items-center justify-center rounded border border-border text-muted-foreground hover:bg-accent hover:text-foreground"
          :aria-label="`Copiar número ${cuenta.numero_cuenta}`"
          @click="void copiarNumero(cuenta.numero_cuenta)"
        >
          <Check v-if="numeroCopiado" class="h-3.5 w-3.5 text-success" aria-hidden="true" />
          <Copy v-else class="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
      <div class="mt-0.5 text-sm font-medium text-foreground">{{ cuenta.titular }}</div>

      <dl class="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-4">
        <div>
          <dt class="text-muted-foreground">Tipo</dt>
          <dd class="mt-0.5 font-medium text-foreground">{{ cuenta.tipo_cliente }}</dd>
        </div>
        <div>
          <dt class="text-muted-foreground">Estatus</dt>
          <dd class="mt-0.5">
            <span
              :class="[
                'inline-block rounded border px-1.5 py-0.5 text-[11px] font-medium',
                cuenta.estatus === 'ACTIVA'
                  ? 'border-success-border bg-success-muted text-success-muted-foreground'
                  : 'border-destructive-border bg-destructive-muted text-destructive-muted-foreground',
              ]"
            >
              {{ cuenta.estatus }}
            </span>
          </dd>
        </div>
        <div>
          <dt class="text-muted-foreground">Sistema</dt>
          <dd class="mt-0.5 font-medium text-foreground">
            {{
              cuenta.sistema
                ? `${cuenta.sistema} · ${NOMBRES_SISTEMAS[cuenta.sistema]}`
                : "Común"
            }}
          </dd>
        </div>
        <div>
          <dt class="text-muted-foreground">Apertura</dt>
          <dd class="mt-0.5 font-medium text-foreground cifra-tabular">
            {{ formatearFechaCalendario(cuenta.fecha_apertura) }}
          </dd>
        </div>
      </dl>

      <RouterLink
        v-if="cuenta.transacciones_rechazadas > 0"
        :to="{ path: '/', query: { q: cuenta.numero_cuenta, estatus: 'RECHAZADA' } }"
        class="mt-3 inline-block text-xs text-destructive underline underline-offset-3"
      >
        Ver {{ cuenta.transacciones_rechazadas }} rechazos en la bitácora →
      </RouterLink>
    </div>

    <div class="md:text-right">
      <div class="text-xs text-muted-foreground">Saldo actual</div>
      <div class="mt-0.5 text-3xl font-semibold tracking-tight text-foreground cifra-tabular">
        {{ formatearImporte(cuenta.saldo) }}
      </div>
      <div class="mt-1 text-xs text-muted-foreground">
        Último movimiento: {{ formatearFechaHoraTabla(cuenta.ultimo_movimiento) }}
      </div>
    </div>
  </div>
</template>
