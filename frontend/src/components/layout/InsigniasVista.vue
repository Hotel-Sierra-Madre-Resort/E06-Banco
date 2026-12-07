<script setup lang="ts">
import { Lock } from "lucide-vue-next";
import { computed } from "vue";

import { ESTADOS_SALUD, type EstadoSaludServicio } from "@/composables/usarSalud";

const props = withDefaults(
  defineProps<{
    estadoSalud: EstadoSaludServicio;
    soloLectura?: boolean;
  }>(),
  { soloLectura: true },
);

const indicadorSalud = computed(() => ESTADOS_SALUD[props.estadoSalud]);
</script>

<template>
  <div class="flex flex-wrap items-center gap-2">
    <div
      v-if="props.soloLectura"
      class="inline-flex items-center gap-1.5 rounded-sm border border-border bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground"
    >
      <Lock class="h-3 w-3" aria-hidden="true" />
      <span>Solo lectura</span>
    </div>

    <div
      data-testid="estado-salud"
      role="status"
      class="inline-flex items-center gap-1.5 rounded-sm border border-border bg-card px-2 py-0.5 text-xs font-medium text-muted-foreground"
    >
      <span :class="['h-2 w-2 rounded-full', indicadorSalud.clasePunto]" aria-hidden="true" />
      <span class="sr-only">Estado del servicio:</span>
      <span>{{ indicadorSalud.etiqueta }}</span>
    </div>
  </div>
</template>
