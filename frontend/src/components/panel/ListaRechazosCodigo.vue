<script setup lang="ts">
import { Lightbulb } from "lucide-vue-next";
import { computed } from "vue";

import type { ResumenPorCodigo } from "@/api/resumen";
import type { CodigoRechazo } from "@/api/transacciones";
import { pistaRechazo } from "@/lib/rechazos";

const props = defineProps<{
  codigos: readonly ResumenPorCodigo[];
}>();

const emit = defineEmits<{
  seleccionar: [codigo: CodigoRechazo];
}>();

const maximoRechazosCodigo = computed(() => Math.max(1, ...props.codigos.map((c) => c.total)));
</script>

<template>
  <div class="rounded-lg border border-border bg-card p-4 shadow-sm">
    <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
      <h2 class="text-sm font-semibold text-foreground">Rechazos por código</h2>
      <span class="text-xs text-muted-foreground">
        Con pista de corrección · clic → bitácora filtrada
      </span>
    </div>

    <div class="divide-y divide-border">
      <button
        v-for="item in codigos"
        :key="item.codigo_rechazo"
        type="button"
        :data-testid="`fila-codigo-${item.codigo_rechazo}`"
        class="grid w-full grid-cols-[44px_1fr_44px] items-center gap-3 py-2.5 text-left transition-colors hover:bg-accent/60"
        @click="emit('seleccionar', item.codigo_rechazo)"
      >
        <span
          class="inline-block rounded border border-destructive-border bg-destructive-muted px-1.5 py-0.5 text-center font-mono text-xs font-medium text-destructive-muted-foreground"
        >
          {{ item.codigo_rechazo }}
        </span>
        <div>
          <div class="text-sm text-foreground">{{ item.motivo }}</div>
          <div class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              class="h-full bg-destructive opacity-75"
              :style="{ width: `${(item.total / maximoRechazosCodigo) * 100}%` }"
            />
          </div>
          <div class="mt-1 flex items-start gap-1.5 text-xs text-muted-foreground">
            <Lightbulb class="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" aria-hidden="true" />
            <span>{{ pistaRechazo(item.codigo_rechazo) }}</span>
          </div>
        </div>
        <span class="text-right font-semibold text-foreground cifra-tabular">
          {{ item.total }}
        </span>
      </button>
    </div>
  </div>
</template>
