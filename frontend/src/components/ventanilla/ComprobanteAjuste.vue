<script setup lang="ts">
import { CheckCircle2, XCircle } from "lucide-vue-next";
import { computed } from "vue";
import { RouterLink } from "vue-router";

import type { DetalleTransaccion } from "@/api/transacciones";
import { etiquetaTipoOperacion, formatearImporte } from "@/lib/formato";

const props = defineProps<{
  detalle: DetalleTransaccion;
}>();

const emit = defineEmits<{
  nuevo: [];
}>();

const esAprobada = computed(() => props.detalle.estatus === "APROBADA");
const numeroCuenta = computed(
  () => props.detalle.cuenta_origen ?? props.detalle.cuenta_destino ?? "",
);
const saldoResultante = computed(() => props.detalle.movimientos[0]?.saldo_resultante ?? null);
</script>

<template>
  <div
    data-testid="comprobante-ajuste"
    :class="[
      'rounded-lg border p-5 shadow-sm',
      esAprobada
        ? 'border-success-border bg-success-muted/40'
        : 'border-destructive-border bg-destructive-muted/40',
    ]"
  >
    <div class="flex items-start gap-3">
      <CheckCircle2
        v-if="esAprobada"
        class="mt-0.5 h-5 w-5 shrink-0 text-success"
        aria-hidden="true"
      />
      <XCircle v-else class="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />

      <div class="min-w-0 flex-1 space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-base font-semibold text-foreground">
            {{
              esAprobada
                ? "Ajuste aprobado"
                : `Ajuste rechazado · ${detalle.codigo_rechazo ?? "RECHAZADA"}`
            }}
          </h2>
          <span class="font-mono text-xs text-muted-foreground">
            {{ detalle.folio_operacion }}
          </span>
        </div>

        <p v-if="!esAprobada && detalle.motivo_rechazo" class="text-sm text-destructive-muted-foreground">
          {{ detalle.motivo_rechazo }}
        </p>

        <dl class="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div class="rounded border border-border bg-card px-3 py-2">
            <dt class="text-muted-foreground">Folio de operación</dt>
            <dd class="mt-0.5 font-mono font-semibold text-foreground">
              {{ detalle.folio_operacion }}
            </dd>
          </div>
          <div class="rounded border border-border bg-card px-3 py-2">
            <dt class="text-muted-foreground">Folio del Banco</dt>
            <dd class="mt-0.5 font-mono font-semibold text-foreground">
              {{ detalle.folio_solicitud ?? "—" }}
            </dd>
          </div>
          <div class="rounded border border-border bg-card px-3 py-2">
            <dt class="text-muted-foreground">{{ etiquetaTipoOperacion(detalle.tipo_operacion) }}</dt>
            <dd class="cifra-tabular mt-0.5 font-semibold text-foreground">
              {{ formatearImporte(detalle.importe) }}
            </dd>
          </div>
          <div class="rounded border border-border bg-card px-3 py-2">
            <dt class="text-muted-foreground">Saldo resultante</dt>
            <dd class="cifra-tabular mt-0.5 font-semibold text-foreground">
              {{ saldoResultante !== null ? formatearImporte(saldoResultante) : "Sin cambios" }}
            </dd>
          </div>
        </dl>

        <div class="flex flex-wrap items-center gap-2 pt-1">
          <RouterLink
            v-if="numeroCuenta"
            :to="`/cuentas/${encodeURIComponent(numeroCuenta)}`"
            class="inline-flex h-8 items-center rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent"
          >
            Ver estado de cuenta
          </RouterLink>
          <RouterLink
            v-if="esAprobada"
            :to="{ path: '/movimientos', query: { q: detalle.folio_operacion } }"
            class="inline-flex h-8 items-center rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent"
          >
            Ver en libro de movimientos
          </RouterLink>
          <RouterLink
            v-else
            :to="{ path: '/', query: { folio: detalle.folio_operacion } }"
            class="inline-flex h-8 items-center rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent"
          >
            Ver detalle en bitácora
          </RouterLink>
          <button
            type="button"
            data-testid="boton-nuevo-ajuste"
            class="inline-flex h-8 items-center rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:opacity-90"
            @click="emit('nuevo')"
          >
            Nuevo ajuste
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
