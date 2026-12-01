<script setup lang="ts">
import { Search, X } from "lucide-vue-next";

import type { Estatus, SistemaSolicitante, TipoOperacion } from "@/api/transacciones";
import type { EstadoFiltrosBitacora } from "@/composables/usarTransacciones";
import { SISTEMAS_SOLICITANTES } from "@/lib/formato";

defineProps<{
  filtros: EstadoFiltrosBitacora;
  total: number;
  cargando: boolean;
  hayFiltrosActivos: boolean;
}>();

const emit = defineEmits<{
  "actualizar:q": [valor: string];
  "actualizar:estatus": [valor: Estatus | ""];
  "actualizar:tipoOperacion": [valor: TipoOperacion | ""];
  "actualizar:sistemaSolicitante": [valor: SistemaSolicitante | ""];
  limpiar: [];
}>();
</script>

<template>
  <div
    class="flex flex-col gap-3 rounded-lg border border-border bg-card p-3.5 shadow-sm lg:flex-row lg:items-center lg:justify-between"
  >
    <div class="flex flex-1 flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
      <div class="relative min-w-[230px] flex-1 sm:max-w-xs">
        <Search
          class="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          data-testid="filtro-q"
          type="search"
          maxlength="120"
          aria-label="Buscar por folio, cuenta o concepto"
          placeholder="Buscar folio, cuenta o concepto..."
          :value="filtros.q"
          class="h-9 w-full rounded-md border border-border bg-background pr-3 pl-9 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
          @input="emit('actualizar:q', ($event.target as HTMLInputElement).value)"
        />
      </div>

      <select
        data-testid="filtro-estatus"
        aria-label="Filtrar por estatus"
        :value="filtros.estatus"
        class="h-9 rounded-md border border-border bg-background px-2.5 text-sm text-foreground focus:border-ring focus:outline-none"
        @change="
          emit('actualizar:estatus', ($event.target as HTMLSelectElement).value as Estatus | '')
        "
      >
        <option value="">Todo estatus</option>
        <option value="APROBADA">Aprobada</option>
        <option value="RECHAZADA">Rechazada</option>
      </select>

      <select
        data-testid="filtro-tipo"
        aria-label="Filtrar por tipo de operación"
        :value="filtros.tipo_operacion"
        class="h-9 rounded-md border border-border bg-background px-2.5 text-sm text-foreground focus:border-ring focus:outline-none"
        @change="
          emit(
            'actualizar:tipoOperacion',
            ($event.target as HTMLSelectElement).value as TipoOperacion | '',
          )
        "
      >
        <option value="">Todo tipo</option>
        <option value="TRANSFERENCIA">Transferencia</option>
        <option value="DEPOSITO">Depósito</option>
        <option value="RETIRO">Retiro</option>
      </select>

      <select
        data-testid="filtro-sistema"
        aria-label="Filtrar por sistema solicitante"
        :value="filtros.sistema_solicitante"
        class="h-9 rounded-md border border-border bg-background px-2.5 text-sm text-foreground focus:border-ring focus:outline-none"
        @change="
          emit(
            'actualizar:sistemaSolicitante',
            ($event.target as HTMLSelectElement).value as SistemaSolicitante | '',
          )
        "
      >
        <option value="">Todo sistema</option>
        <option v-for="sistema in SISTEMAS_SOLICITANTES" :key="sistema" :value="sistema">
          {{ sistema }}
        </option>
      </select>

      <button
        v-if="hayFiltrosActivos"
        type="button"
        data-testid="boton-limpiar-filtros-barra"
        class="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-secondary px-2.5 text-xs font-medium text-secondary-foreground transition-colors hover:bg-accent"
        @click="emit('limpiar')"
      >
        <X class="h-3.5 w-3.5" aria-hidden="true" />
        <span>Limpiar</span>
      </button>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-2.5 lg:justify-end">
      <span
        data-testid="contador-registros"
        class="text-xs font-medium text-muted-foreground"
        aria-live="polite"
      >
        <template v-if="cargando">Consultando…</template>
        <template v-else>{{ total }} {{ total === 1 ? "registro" : "registros" }}</template>
      </span>

      <slot name="acciones" />
    </div>
  </div>
</template>
