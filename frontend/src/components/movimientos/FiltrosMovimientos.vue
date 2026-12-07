<script setup lang="ts">
import { Search, X } from "lucide-vue-next";

import type { OrigenTransaccion, TipoMovimiento, TipoOperacion } from "@/api/transacciones";
import { ORIGENES_TRANSACCION, etiquetaCargoAbono, etiquetaOrigen } from "@/lib/formato";
import type { EstadoFiltrosMovimientos } from "@/lib/queryMovimientos";

defineProps<{
  filtros: EstadoFiltrosMovimientos;
  total: number;
  cargando: boolean;
  hayFiltrosActivos: boolean;
}>();

const emit = defineEmits<{
  "actualizar:q": [valor: string];
  "actualizar:numeroCuenta": [valor: string];
  "actualizar:tipoMovimiento": [valor: TipoMovimiento | ""];
  "actualizar:tipoOperacion": [valor: TipoOperacion | ""];
  "actualizar:sistemaSolicitante": [valor: OrigenTransaccion | ""];
  "actualizar:desde": [valor: string];
  "actualizar:hasta": [valor: string];
  limpiar: [];
}>();

function manejarEntradaCuenta(evento: Event): void {
  const input = evento.target as HTMLInputElement;
  const limpio = input.value.replace(/\D/g, "").slice(0, 10);
  if (input.value !== limpio) {
    input.value = limpio;
  }
  emit("actualizar:numeroCuenta", limpio);
}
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
          aria-label="Buscar por folio, cuenta, titular o concepto"
          placeholder="Buscar folio, cuenta, titular o concepto..."
          :value="filtros.q"
          class="h-9 w-full rounded-md border border-border bg-background pr-3 pl-9 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none"
          @input="emit('actualizar:q', ($event.target as HTMLInputElement).value)"
        />
      </div>

      <input
        data-testid="filtro-cuenta"
        type="text"
        inputmode="numeric"
        maxlength="10"
        aria-label="Filtrar por número de cuenta (10 dígitos)"
        placeholder="Cuenta (10 dígitos)"
        :value="filtros.numero_cuenta"
        class="h-9 w-40 rounded-md border border-border bg-background px-2.5 font-mono text-sm text-foreground placeholder:font-sans placeholder:text-muted-foreground focus:border-ring focus:outline-none"
        @input="manejarEntradaCuenta"
      />

      <select
        data-testid="filtro-tipo-movimiento"
        aria-label="Filtrar por tipo de movimiento"
        :value="filtros.tipo_movimiento"
        class="h-9 rounded-md border border-border bg-background px-2.5 text-sm text-foreground focus:border-ring focus:outline-none"
        @change="
          emit(
            'actualizar:tipoMovimiento',
            ($event.target as HTMLSelectElement).value as TipoMovimiento | '',
          )
        "
      >
        <option value="">Todo movimiento</option>
        <option value="DEPOSITO">{{ etiquetaCargoAbono("DEPOSITO") }}</option>
        <option value="RETIRO">{{ etiquetaCargoAbono("RETIRO") }}</option>
      </select>

      <select
        data-testid="filtro-tipo-operacion"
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
        <option value="">Toda operación</option>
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
