<script setup lang="ts">
import { Search, X } from "lucide-vue-next";

import type {
  CodigoRechazo,
  Estatus,
  OrigenTransaccion,
  TipoOperacion,
} from "@/api/transacciones";
import type { EstadoFiltrosBitacora } from "@/lib/queryBitacora";
import { CODIGOS_RECHAZO, ORIGENES_TRANSACCION, etiquetaOrigen } from "@/lib/formato";

defineProps<{
  filtros: EstadoFiltrosBitacora;
  total: number;
  cargando: boolean;
  hayFiltrosActivos: boolean;
}>();

const emit = defineEmits<{
  "actualizar:q": [valor: string];
  "actualizar:estatus": [valor: Estatus | ""];
  "actualizar:codigoRechazo": [valor: CodigoRechazo | ""];
  "actualizar:tipoOperacion": [valor: TipoOperacion | ""];
  "actualizar:sistemaSolicitante": [valor: OrigenTransaccion | ""];
  "actualizar:desde": [valor: string];
  "actualizar:hasta": [valor: string];
  limpiar: [];
}>();
</script>

<template>
  <div class="flex flex-col gap-3 rounded-lg border border-border bg-card p-3.5 shadow-sm">
    <div class="flex flex-wrap items-center gap-2.5">
      <div class="relative min-w-[220px] flex-1 sm:max-w-xs">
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
        data-testid="filtro-codigo-rechazo"
        aria-label="Filtrar por código de rechazo"
        :value="filtros.codigo_rechazo"
        :disabled="filtros.estatus === 'APROBADA'"
        class="h-9 rounded-md border border-border bg-background px-2.5 text-sm text-foreground focus:border-ring focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
        @change="
          emit(
            'actualizar:codigoRechazo',
            ($event.target as HTMLSelectElement).value as CodigoRechazo | '',
          )
        "
      >
        <option value="">Todo código</option>
        <option v-for="codigo in CODIGOS_RECHAZO" :key="codigo" :value="codigo">
          {{ codigo }}
        </option>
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
            ($event.target as HTMLSelectElement).value as OrigenTransaccion | '',
          )
        "
      >
        <option value="">Todo sistema</option>
        <option v-for="sistema in ORIGENES_TRANSACCION" :key="sistema" :value="sistema">
          {{ etiquetaOrigen(sistema) }}
        </option>
      </select>

      <label class="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <span>Desde</span>
        <input
          data-testid="filtro-desde"
          type="date"
          aria-label="Filtrar desde fecha"
          :value="filtros.desde"
          :max="filtros.hasta || undefined"
          class="h-9 rounded-md border border-border bg-background px-2.5 text-sm text-foreground focus:border-ring focus:outline-none"
          @change="emit('actualizar:desde', ($event.target as HTMLInputElement).value)"
        />
      </label>

      <label class="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <span>Hasta</span>
        <input
          data-testid="filtro-hasta"
          type="date"
          aria-label="Filtrar hasta fecha"
          :value="filtros.hasta"
          :min="filtros.desde || undefined"
          class="h-9 rounded-md border border-border bg-background px-2.5 text-sm text-foreground focus:border-ring focus:outline-none"
          @change="emit('actualizar:hasta', ($event.target as HTMLInputElement).value)"
        />
      </label>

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

    <div
      class="flex flex-wrap items-center justify-between gap-2.5 border-t border-border/70 pt-2.5"
    >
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
