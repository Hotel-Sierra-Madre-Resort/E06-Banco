<script setup lang="ts">
import { Search, X } from "lucide-vue-next";

import type { EstatusCuenta, TipoCliente } from "@/api/cuentas";
import type { SistemaSolicitante } from "@/api/transacciones";
import {
  ESTATUS_CUENTA,
  SISTEMAS_SOLICITANTES,
  TIPOS_CLIENTE,
  etiquetaEstatusCuenta,
  etiquetaTipoCliente,
} from "@/lib/formato";
import type { EstadoFiltrosCuentas } from "@/lib/queryCuentas";

defineProps<{
  filtros: EstadoFiltrosCuentas;
  total: number;
  hayFiltrosActivos: boolean;
}>();

const emit = defineEmits<{
  "actualizar-q": [valor: string];
  "actualizar-sistema": [valor: SistemaSolicitante | ""];
  "actualizar-tipo": [valor: TipoCliente | ""];
  "actualizar-estatus": [valor: EstatusCuenta | ""];
  limpiar: [];
}>();
</script>

<template>
  <div class="flex flex-wrap items-center gap-2 border-b border-border p-3">
    <div class="relative min-w-[240px] flex-1">
      <Search
        class="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <input
        data-testid="filtro-q-cuentas"
        type="search"
        :value="filtros.q"
        maxlength="120"
        aria-label="Buscar cuenta por número o titular"
        placeholder="Buscar por número o titular…"
        class="h-9 w-full rounded-md border border-border bg-background pr-3 pl-9 text-sm text-foreground placeholder:text-muted-foreground"
        @input="(e) => emit('actualizar-q', (e.target as HTMLInputElement).value)"
      />
    </div>

    <select
      data-testid="filtro-sistema-cuentas"
      :value="filtros.sistema"
      aria-label="Filtrar por sistema"
      class="h-9 rounded-md border border-border bg-background px-2.5 text-sm text-foreground"
      @change="
        (e) => emit('actualizar-sistema', (e.target as HTMLSelectElement).value as SistemaSolicitante | '')
      "
    >
      <option value="">Sistema: Todos</option>
      <option v-for="sistema in SISTEMAS_SOLICITANTES" :key="sistema" :value="sistema">
        {{ sistema }}
      </option>
    </select>

    <select
      data-testid="filtro-tipo-cuentas"
      :value="filtros.tipo_cliente"
      aria-label="Filtrar por tipo de cliente"
      class="h-9 rounded-md border border-border bg-background px-2.5 text-sm text-foreground"
      @change="
        (e) => emit('actualizar-tipo', (e.target as HTMLSelectElement).value as TipoCliente | '')
      "
    >
      <option value="">Tipo: Todos</option>
      <option v-for="tipo in TIPOS_CLIENTE" :key="tipo" :value="tipo">
        {{ etiquetaTipoCliente(tipo) }}
      </option>
    </select>

    <select
      data-testid="filtro-estatus-cuentas"
      :value="filtros.estatus"
      aria-label="Filtrar por estatus"
      class="h-9 rounded-md border border-border bg-background px-2.5 text-sm text-foreground"
      @change="
        (e) => emit('actualizar-estatus', (e.target as HTMLSelectElement).value as EstatusCuenta | '')
      "
    >
      <option value="">Estatus: Todos</option>
      <option v-for="est in ESTATUS_CUENTA" :key="est" :value="est">
        {{ etiquetaEstatusCuenta(est) }}
      </option>
    </select>

    <button
      v-if="hayFiltrosActivos"
      type="button"
      class="inline-flex h-9 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
      @click="emit('limpiar')"
    >
      <X class="h-3.5 w-3.5" aria-hidden="true" />
      <span>Limpiar</span>
    </button>

    <span class="ml-auto text-xs text-muted-foreground cifra-tabular">
      {{ total }} {{ total === 1 ? "cuenta" : "cuentas" }}
    </span>
  </div>
</template>
