<script setup lang="ts">
import type { DetalleTransaccion, Estatus, TipoOperacion } from "@/api/transacciones";
import LogoSierraMadre from "@/components/bitacora/LogoSierraMadre.vue";
import { formatearFechaSolo, formatearHoraSolo, formatearImporte } from "@/lib/formato";

defineProps<{
  detalle: DetalleTransaccion;
}>();

const TIPOS: readonly { valor: TipoOperacion; etiqueta: string }[] = [
  { valor: "DEPOSITO", etiqueta: "Depósito" },
  { valor: "RETIRO", etiqueta: "Retiro" },
  { valor: "TRANSFERENCIA", etiqueta: "Transferencia" },
];

const ESTATUS_OPCIONES: readonly { valor: Estatus; etiqueta: string }[] = [
  { valor: "APROBADA", etiqueta: "Aprobada" },
  { valor: "RECHAZADA", etiqueta: "Rechazada" },
];
</script>

<template>
  <article
    aria-label="Formato FR06-04 Comprobante de Transacción"
    class="overflow-hidden rounded-md border border-border bg-card text-xs text-foreground"
  >
    <div class="grid grid-cols-1 border-b border-border sm:grid-cols-[1fr_auto]">
      <div class="space-y-0.5 px-3.5 py-2.5">
        <p class="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
          SIERRA MADRE HOTEL RESORT – BANCO
        </p>
        <p class="text-sm font-bold tracking-tight text-foreground uppercase">
          COMPROBANTE DE TRANSACCIÓN
        </p>
        <p class="font-mono text-[11px] font-semibold text-brand-foreground">CÓDIGO: FR06-04</p>
      </div>
      <div
        class="flex items-center justify-start border-t border-border bg-muted/30 px-3.5 py-2.5 sm:justify-end sm:border-t-0 sm:border-l"
      >
        <LogoSierraMadre />
      </div>
    </div>

    <div
      class="border-b border-border bg-muted/60 px-3.5 py-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase"
    >
      DATOS DE CONTROL
    </div>

    <div class="grid grid-cols-1 divide-y divide-border border-b border-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
      <div class="px-3.5 py-2">
        <p class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
          FOLIO DE OPERACIÓN
        </p>
        <p class="mt-0.5 font-mono text-xs font-semibold text-foreground">
          {{ detalle.folio_operacion }}
        </p>
      </div>
      <div class="px-3.5 py-2">
        <p class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">FECHA</p>
        <p class="cifra-tabular mt-0.5 text-xs font-medium text-foreground">
          {{ formatearFechaSolo(detalle.fecha_hora) }}
        </p>
      </div>
    </div>

    <div class="grid grid-cols-1 divide-y divide-border border-b border-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
      <div class="px-3.5 py-2">
        <p class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
          FOLIO DE SOLICITUD
        </p>
        <p class="mt-0.5 font-mono text-xs font-medium text-foreground">
          {{ detalle.folio_solicitud ?? "—" }}
        </p>
      </div>
      <div class="px-3.5 py-2">
        <p class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">HORA</p>
        <p class="cifra-tabular mt-0.5 text-xs font-medium text-foreground">
          {{ formatearHoraSolo(detalle.fecha_hora) }}
        </p>
      </div>
    </div>

    <div
      class="border-b border-border bg-muted/60 px-3.5 py-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase"
    >
      DETALLE DE LA OPERACIÓN
    </div>

    <div class="border-b border-border px-3.5 py-2.5">
      <p class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
        TIPO DE OPERACIÓN
      </p>
      <div class="mt-1.5 flex flex-wrap items-center gap-4">
        <span
          v-for="opcion in TIPOS"
          :key="opcion.valor"
          role="checkbox"
          aria-readonly="true"
          :data-testid="`casilla-tipo-${opcion.valor}`"
          :aria-checked="detalle.tipo_operacion === opcion.valor ? 'true' : 'false'"
          class="inline-flex items-center gap-1.5 text-xs font-medium text-foreground"
        >
          <span
            :class="[
              'inline-flex h-4 w-4 items-center justify-center rounded-[3px] border text-[10px] font-bold',
              detalle.tipo_operacion === opcion.valor
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-input bg-background text-transparent',
            ]"
            aria-hidden="true"
          >
            {{ detalle.tipo_operacion === opcion.valor ? "✓" : "" }}
          </span>
          <span>{{ opcion.etiqueta }}</span>
        </span>
      </div>
    </div>

    <div class="grid grid-cols-1 divide-y divide-border border-b border-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
      <div class="px-3.5 py-2">
        <p class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
          CUENTA ORIGEN
        </p>
        <p class="mt-0.5 font-mono text-xs font-medium text-foreground">
          {{ detalle.cuenta_origen ?? "—" }}
        </p>
      </div>
      <div class="px-3.5 py-2">
        <p class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
          CUENTA DESTINO
        </p>
        <p class="mt-0.5 font-mono text-xs font-medium text-foreground">
          {{ detalle.cuenta_destino ?? "—" }}
        </p>
      </div>
    </div>

    <div class="border-b border-border px-3.5 py-2">
      <p class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">IMPORTE</p>
      <p class="cifra-tabular mt-0.5 text-sm font-semibold text-foreground">
        {{ formatearImporte(detalle.importe) }}
      </p>
    </div>

    <div
      class="border-b border-border bg-muted/60 px-3.5 py-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase"
    >
      RESULTADO DE LA OPERACIÓN
    </div>

    <div class="grid grid-cols-1 divide-y divide-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
      <div class="px-3.5 py-2.5">
        <p class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
          ESTATUS
        </p>
        <div class="mt-1.5 flex flex-wrap items-center gap-4">
          <span
            v-for="opcion in ESTATUS_OPCIONES"
            :key="opcion.valor"
            role="checkbox"
            aria-readonly="true"
            :data-testid="`casilla-estatus-${opcion.valor}`"
            :aria-checked="detalle.estatus === opcion.valor ? 'true' : 'false'"
            class="inline-flex items-center gap-1.5 text-xs font-medium text-foreground"
          >
            <span
              :class="[
                'inline-flex h-4 w-4 items-center justify-center rounded-[3px] border text-[10px] font-bold',
                detalle.estatus === opcion.valor
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-input bg-background text-transparent',
              ]"
              aria-hidden="true"
            >
              {{ detalle.estatus === opcion.valor ? "✓" : "" }}
            </span>
            <span>{{ opcion.etiqueta }}</span>
          </span>
        </div>
      </div>

      <div class="px-3.5 py-2.5">
        <p class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
          CÓDIGO DE RECHAZO
        </p>
        <p class="mt-1 font-mono text-xs font-semibold text-foreground">
          {{ detalle.codigo_rechazo ?? "—" }}
        </p>
      </div>
    </div>
  </article>
</template>
