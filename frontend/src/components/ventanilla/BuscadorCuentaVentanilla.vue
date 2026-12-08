<script setup lang="ts">
import { Search, X } from "lucide-vue-next";
import { onScopeDispose, ref } from "vue";

import { listarCuentas, type ResumenCuenta } from "@/api/cuentas";
import { ErrorServicio } from "@/api/transacciones";
import {
  NOMBRES_SISTEMAS,
  etiquetaEstatusCuenta,
  formatearImporte,
} from "@/lib/formato";

defineProps<{
  cuentaSeleccionada: ResumenCuenta | null;
  deshabilitado?: boolean;
}>();

const emit = defineEmits<{
  seleccionar: [cuenta: ResumenCuenta | null];
}>();

const busqueda = ref("");
const resultados = ref<ResumenCuenta[]>([]);
const buscando = ref(false);
const errorBusqueda = ref<string | null>(null);
const yaBusco = ref(false);

let controlador: AbortController | null = null;
let temporizador: ReturnType<typeof setTimeout> | null = null;

function cancelarPendiente(): void {
  if (temporizador !== null) {
    clearTimeout(temporizador);
    temporizador = null;
  }
  if (controlador) {
    controlador.abort();
    controlador = null;
  }
  buscando.value = false;
}

async function ejecutarBusqueda(texto: string): Promise<void> {
  if (controlador) {
    controlador.abort();
  }
  const actual = new AbortController();
  controlador = actual;
  buscando.value = true;
  errorBusqueda.value = null;

  try {
    const respuesta = await listarCuentas({ q: texto, limite: 10 }, actual.signal);
    if (controlador !== actual) return;
    resultados.value = respuesta.cuentas;
    yaBusco.value = true;
  } catch (causa) {
    if (causa instanceof DOMException && causa.name === "AbortError") return;
    if (controlador !== actual) return;
    errorBusqueda.value =
      causa instanceof ErrorServicio
        ? causa.message
        : "No se pudo buscar la cuenta en este momento.";
  } finally {
    if (controlador === actual) {
      buscando.value = false;
    }
  }
}

function limpiarResultados(): void {
  resultados.value = [];
  yaBusco.value = false;
  errorBusqueda.value = null;
}

function manejarInput(evento: Event): void {
  const valor = (evento.target as HTMLInputElement).value;
  busqueda.value = valor;
  cancelarPendiente();

  const limpia = valor.trim();
  if (!limpia) {
    limpiarResultados();
    return;
  }

  temporizador = setTimeout(() => {
    temporizador = null;
    void ejecutarBusqueda(limpia);
  }, 300);
}

function seleccionar(cuenta: ResumenCuenta): void {
  emit("seleccionar", cuenta);
  busqueda.value = "";
  limpiarResultados();
}

function limpiarSeleccion(): void {
  emit("seleccionar", null);
}

onScopeDispose(() => {
  cancelarPendiente();
});
</script>

<template>
  <div class="space-y-2.5">
    <div
      v-if="cuentaSeleccionada"
      data-testid="cuenta-seleccionada"
      class="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-secondary/60 px-3.5 py-2.5"
    >
      <div class="space-y-0.5">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-mono text-sm font-semibold text-foreground">
            {{ cuentaSeleccionada.numero_cuenta }}
          </span>
          <span
            :class="[
              'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium',
              cuentaSeleccionada.estatus === 'ACTIVA'
                ? 'border-success-border bg-success-muted text-success-muted-foreground'
                : 'border-destructive-border bg-destructive-muted text-destructive-muted-foreground',
            ]"
          >
            {{ etiquetaEstatusCuenta(cuentaSeleccionada.estatus) }}
          </span>
          <span v-if="cuentaSeleccionada.sistema" class="text-xs text-muted-foreground">
            {{ cuentaSeleccionada.sistema }} · {{ NOMBRES_SISTEMAS[cuentaSeleccionada.sistema] }}
          </span>
        </div>
        <p class="text-sm font-medium text-foreground">{{ cuentaSeleccionada.titular }}</p>
        <p class="text-xs text-muted-foreground">
          Saldo actual:
          <span class="cifra-tabular font-semibold text-foreground">
            {{ formatearImporte(cuentaSeleccionada.saldo) }}
          </span>
        </p>
      </div>

      <button
        type="button"
        data-testid="boton-cambiar-cuenta"
        :disabled="deshabilitado"
        class="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
        @click="limpiarSeleccion"
      >
        <X class="h-3.5 w-3.5" aria-hidden="true" />
        <span>Cambiar</span>
      </button>
    </div>

    <div v-else class="space-y-2">
      <div class="relative">
        <Search
          class="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          data-testid="input-buscar-cuenta"
          type="search"
          maxlength="120"
          :disabled="deshabilitado"
          :value="busqueda"
          aria-label="Buscar cuenta por número o titular"
          placeholder="Buscar cuenta por número de 10 dígitos o nombre del titular..."
          class="h-9 w-full rounded-md border border-border bg-background pr-3 pl-9 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
          @input="manejarInput"
        />
      </div>

      <p v-if="buscando" aria-live="polite" class="text-xs text-muted-foreground">
        Buscando cuentas…
      </p>
      <p
        v-else-if="errorBusqueda"
        role="alert"
        class="text-xs text-destructive-muted-foreground"
      >
        {{ errorBusqueda }}
      </p>
      <p
        v-else-if="yaBusco && resultados.length === 0"
        aria-live="polite"
        class="text-xs text-muted-foreground"
      >
        No se encontraron cuentas que coincidan con «{{ busqueda.trim() }}».
      </p>

      <ul
        v-if="resultados.length > 0"
        class="divide-y divide-border overflow-hidden rounded-md border border-border bg-background"
      >
        <li v-for="cuenta in resultados" :key="cuenta.numero_cuenta">
          <button
            type="button"
            :data-testid="`opcion-cuenta-${cuenta.numero_cuenta}`"
            class="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-accent"
            @click="seleccionar(cuenta)"
          >
            <div>
              <span class="font-mono text-xs font-semibold text-foreground">
                {{ cuenta.numero_cuenta }}
              </span>
              <span class="ml-2 text-foreground">{{ cuenta.titular }}</span>
            </div>
            <div class="flex items-center gap-2 text-xs">
              <span
                :class="
                  cuenta.estatus === 'ACTIVA'
                    ? 'text-success-muted-foreground'
                    : 'text-destructive-muted-foreground'
                "
              >
                {{ etiquetaEstatusCuenta(cuenta.estatus) }}
              </span>
              <span class="cifra-tabular font-medium text-foreground">
                {{ formatearImporte(cuenta.saldo) }}
              </span>
            </div>
          </button>
        </li>
      </ul>
    </div>
  </div>
</template>
