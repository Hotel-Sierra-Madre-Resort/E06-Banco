<script setup lang="ts">
import type { DetalleTransaccion } from "@/api/transacciones";
import LogoSierraMadre from "@/components/bitacora/LogoSierraMadre.vue";
import {
  etiquetaOrigen,
  formatearFechaSolo,
  formatearHoraSolo,
  formatearImporte,
} from "@/lib/formato";

defineProps<{
  detalle: DetalleTransaccion;
}>();
</script>

<template>
  <article
    aria-label="Formato FR06-03 Solicitud de Transferencia"
    class="overflow-hidden rounded-md border border-border bg-card text-xs text-foreground"
  >
    <div class="grid grid-cols-1 border-b border-border sm:grid-cols-[1fr_auto]">
      <div class="space-y-0.5 px-3.5 py-2.5">
        <p class="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
          SIERRA MADRE HOTEL RESORT – BANCO
        </p>
        <p class="text-sm font-bold tracking-tight text-foreground uppercase">
          SOLICITUD DE TRANSFERENCIA
        </p>
        <p class="font-mono text-[11px] font-semibold text-brand-foreground">CÓDIGO: FR06-03</p>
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
          No. FOLIO
        </p>
        <p class="mt-0.5 font-mono text-xs font-semibold text-foreground">
          {{ detalle.folio_solicitud ?? "—" }}
        </p>
      </div>
      <div class="px-3.5 py-2">
        <p class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">FECHA</p>
        <p data-testid="fr03-fecha" class="cifra-tabular mt-0.5 text-xs font-medium text-foreground">
          {{ formatearFechaSolo(detalle.fecha_hora_solicitud) }}
        </p>
      </div>
    </div>

    <div class="grid grid-cols-1 divide-y divide-border border-b border-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
      <div class="px-3.5 py-2">
        <p class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
          SISTEMA SOLICITANTE
        </p>
        <p class="mt-0.5 font-mono text-xs font-medium text-foreground">
          {{ detalle.sistema_solicitante ? etiquetaOrigen(detalle.sistema_solicitante) : "—" }}
        </p>
      </div>
      <div class="px-3.5 py-2">
        <p class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">HORA</p>
        <p class="cifra-tabular mt-0.5 text-xs font-medium text-foreground">
          {{ formatearHoraSolo(detalle.fecha_hora_solicitud) }}
        </p>
      </div>
    </div>

    <div
      class="border-b border-border bg-muted/60 px-3.5 py-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase"
    >
      DATOS DE LA TRANSFERENCIA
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
      <p class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
        TITULAR DE LA CUENTA ORIGEN
      </p>
      <p data-testid="fr03-titular-origen" class="mt-0.5 text-xs font-medium text-foreground">
        {{ detalle.titular_origen ?? "—" }}
      </p>
    </div>

    <div class="grid grid-cols-1 divide-y divide-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
      <div class="px-3.5 py-2">
        <p class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
          IMPORTE
        </p>
        <p class="cifra-tabular mt-0.5 text-sm font-semibold text-foreground">
          {{ formatearImporte(detalle.importe) }}
        </p>
      </div>
      <div class="px-3.5 py-2">
        <p class="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
          CONCEPTO / REFERENCIA
        </p>
        <p class="mt-0.5 text-xs font-medium text-foreground">
          {{ detalle.concepto ?? "—" }}
        </p>
      </div>
    </div>
  </article>
</template>
