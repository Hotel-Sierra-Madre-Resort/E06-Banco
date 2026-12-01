<script setup lang="ts">
import { Lock } from "lucide-vue-next";
</script>

<template>
  <section class="space-y-5">
    <header class="space-y-1.5">
      <div
        class="inline-flex items-center gap-1.5 rounded-sm border border-border bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground"
      >
        <Lock class="h-3 w-3" aria-hidden="true" />
        <span>Solo lectura</span>
      </div>
      <h1 class="text-2xl leading-8 font-semibold tracking-[-0.02em] text-foreground">
        Transacciones
      </h1>
      <p class="text-sm text-muted-foreground">
        Todas las operaciones recibidas, aprobadas o rechazadas, con su comprobante y sus
        movimientos.
      </p>
    </header>
  </section>
</template>
