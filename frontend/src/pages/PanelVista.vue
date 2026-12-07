<script setup lang="ts">
import { AlertCircle, Lock, RefreshCw } from "lucide-vue-next";
import { computed } from "vue";
import { useRouter } from "vue-router";

import type { ResumenPorSistema } from "@/api/resumen";
import type { CodigoRechazo } from "@/api/transacciones";
import GraficaActividadDiaria from "@/components/panel/GraficaActividadDiaria.vue";
import ListaRechazosCodigo from "@/components/panel/ListaRechazosCodigo.vue";
import TablaIntegracionSistemas from "@/components/panel/TablaIntegracionSistemas.vue";
import { usarResumen } from "@/composables/usarResumen";
import { ESTADOS_SALUD, usarSalud } from "@/composables/usarSalud";
import {
  etiquetaTipoOperacion,
  formatearHoraActualizacion,
  formatearImporte,
  formatearPorcentaje,
} from "@/lib/formato";
import { calcularRangoDias, completarSerieDiaria } from "@/lib/series";

const router = useRouter();

const { estadoSalud, verificarSalud } = usarSalud();
const {
  rango,
  resumen,
  cargando,
  error,
  ultimaActualizacion,
  recargar,
  seleccionarDias,
  actualizarDesde,
  actualizarHasta,
} = usarResumen();

const indicadorSalud = computed(() => ESTADOS_SALUD[estadoSalud.value]);
const textoActualizacion = computed(() =>
  ultimaActualizacion.value
    ? `Actualizado ${formatearHoraActualizacion(ultimaActualizacion.value)}`
    : "",
);

const chipActivo = computed<"hoy" | "7" | "30" | "todo" | null>(() => {
  if (!rango.desde && !rango.hasta) return "todo";
  for (const [clave, dias] of [
    ["hoy", 1],
    ["7", 7],
    ["30", 30],
  ] as const) {
    const esperado = calcularRangoDias(dias);
    if (rango.desde === esperado.desde && rango.hasta === esperado.hasta) return clave;
  }
  return null;
});

const sistemasActivos = computed(() => {
  if (!resumen.value) return 0;
  return resumen.value.por_sistema.filter((s) => s.sistema_solicitante !== null && s.total > 0)
    .length;
});

const serieDiaria = computed(() =>
  completarSerieDiaria(resumen.value?.por_dia ?? [], rango.desde, rango.hasta),
);

async function manejarActualizar(): Promise<void> {
  await Promise.all([recargar(), verificarSalud()]);
}

function queryConRango(base: Record<string, string>): Record<string, string> {
  const query = { ...base };
  if (rango.desde) query.desde = rango.desde;
  if (rango.hasta) query.hasta = rango.hasta;
  return query;
}

function abrirBitacoraSistema(fila: ResumenPorSistema): void {
  if (fila.sistema_solicitante === null) {
    void router.push({
      path: "/",
      query: queryConRango({ estatus: "RECHAZADA", codigo_rechazo: "R06" }),
    });
    return;
  }
  void router.push({
    path: "/",
    query: queryConRango({ sistema_solicitante: fila.sistema_solicitante }),
  });
}

function abrirBitacoraCodigo(codigo: CodigoRechazo): void {
  void router.push({
    path: "/",
    query: queryConRango({ codigo_rechazo: codigo }),
  });
}
</script>

<template>
  <section class="space-y-4">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <div class="flex flex-wrap items-center gap-2">
          <span
            class="inline-flex items-center gap-1.5 rounded border border-border bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground"
          >
            <Lock class="h-3 w-3" aria-hidden="true" />
            <span>Solo lectura</span>
          </span>
          <span
            class="inline-flex items-center gap-1.5 rounded border border-border bg-card px-2 py-0.5 text-xs font-medium text-muted-foreground"
          >
            <span :class="['h-2 w-2 rounded-full', indicadorSalud.clasePunto]" aria-hidden="true" />
            <span>{{ indicadorSalud.etiqueta }}</span>
          </span>
        </div>
        <h1 class="mt-1.5 text-2xl font-semibold tracking-tight text-foreground">
          Panel de integración
        </h1>
        <p class="text-sm text-muted-foreground">
          Cómo va cada sistema del hotel contra el Banco: volumen, rechazos y última actividad.
        </p>
      </div>

      <div class="flex items-center gap-2">
        <span v-if="textoActualizacion" class="text-xs text-muted-foreground">
          {{ textoActualizacion }}
        </span>
        <button
          type="button"
          class="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent"
          :disabled="cargando"
          @click="manejarActualizar"
        >
          <RefreshCw :class="['h-3.5 w-3.5', cargando && 'animate-spin']" aria-hidden="true" />
          <span>Actualizar</span>
        </button>
      </div>
    </header>

    <div class="flex flex-wrap items-center gap-2">
      <button
        type="button"
        data-testid="chip-periodo-hoy"
        :aria-pressed="chipActivo === 'hoy'"
        :class="[
          'h-8 rounded-full border px-3 text-xs transition-colors',
          chipActivo === 'hoy'
            ? 'border-primary bg-accent font-medium text-foreground'
            : 'border-border bg-background text-muted-foreground hover:text-foreground',
        ]"
        @click="seleccionarDias(1)"
      >
        Hoy
      </button>
      <button
        type="button"
        data-testid="chip-periodo-7"
        :aria-pressed="chipActivo === '7'"
        :class="[
          'h-8 rounded-full border px-3 text-xs transition-colors',
          chipActivo === '7'
            ? 'border-primary bg-accent font-medium text-foreground'
            : 'border-border bg-background text-muted-foreground hover:text-foreground',
        ]"
        @click="seleccionarDias(7)"
      >
        7 días
      </button>
      <button
        type="button"
        data-testid="chip-periodo-30"
        :aria-pressed="chipActivo === '30'"
        :class="[
          'h-8 rounded-full border px-3 text-xs transition-colors',
          chipActivo === '30'
            ? 'border-primary bg-accent font-medium text-foreground'
            : 'border-border bg-background text-muted-foreground hover:text-foreground',
        ]"
        @click="seleccionarDias(30)"
      >
        30 días
      </button>
      <button
        type="button"
        data-testid="chip-periodo-todo"
        :aria-pressed="chipActivo === 'todo'"
        :class="[
          'h-8 rounded-full border px-3 text-xs transition-colors',
          chipActivo === 'todo'
            ? 'border-primary bg-accent font-medium text-foreground'
            : 'border-border bg-background text-muted-foreground hover:text-foreground',
        ]"
        @click="seleccionarDias(null)"
      >
        Todo
      </button>

      <div class="flex items-center gap-2 text-xs text-muted-foreground sm:ml-2">
        <label for="panel-desde">Del</label>
        <input
          id="panel-desde"
          data-testid="input-panel-desde"
          type="date"
          :value="rango.desde"
          :max="rango.hasta || undefined"
          class="h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground"
          @change="(e) => actualizarDesde((e.target as HTMLInputElement).value)"
        />
        <label for="panel-hasta">al</label>
        <input
          id="panel-hasta"
          data-testid="input-panel-hasta"
          type="date"
          :value="rango.hasta"
          :min="rango.desde || undefined"
          class="h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground"
          @change="(e) => actualizarHasta((e.target as HTMLInputElement).value)"
        />
      </div>
    </div>

    <div
      v-if="error"
      role="alert"
      class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive-border bg-destructive-muted px-4 py-3 text-sm text-destructive-muted-foreground"
    >
      <div class="flex items-center gap-2">
        <AlertCircle class="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{{ error }}</span>
      </div>
      <button
        type="button"
        data-testid="boton-reintentar-panel"
        class="rounded-md border border-destructive-border bg-card px-3 py-1 text-xs font-medium text-foreground hover:bg-accent"
        @click="manejarActualizar"
      >
        Reintentar
      </button>
    </div>

    <template v-if="resumen">
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div class="rounded-lg border border-border bg-card p-4 shadow-sm">
          <div class="text-xs text-muted-foreground">Transacciones</div>
          <div class="mt-1 text-2xl font-semibold tracking-tight text-foreground cifra-tabular">
            {{ resumen.totales.total.toLocaleString("es-MX") }}
          </div>
          <div class="mt-0.5 text-xs text-muted-foreground">
            {{ sistemasActivos }} de 8 sistemas con actividad
          </div>
        </div>

        <div class="rounded-lg border border-border bg-card p-4 shadow-sm">
          <div class="text-xs text-muted-foreground">Aprobadas</div>
          <div class="mt-1 text-2xl font-semibold tracking-tight text-success cifra-tabular">
            {{ resumen.totales.aprobadas.toLocaleString("es-MX") }}
          </div>
          <div class="mt-0.5 text-xs text-muted-foreground">
            {{ formatearPorcentaje(resumen.totales.aprobadas, resumen.totales.total) }} del total
          </div>
        </div>

        <div class="rounded-lg border border-border bg-card p-4 shadow-sm">
          <div class="text-xs text-muted-foreground">Rechazadas</div>
          <div class="mt-1 text-2xl font-semibold tracking-tight text-destructive cifra-tabular">
            {{ resumen.totales.rechazadas.toLocaleString("es-MX") }}
          </div>
          <div class="mt-0.5 text-xs text-muted-foreground">
            Tasa de rechazo
            {{ formatearPorcentaje(resumen.totales.rechazadas, resumen.totales.total) }}
          </div>
        </div>

        <div class="rounded-lg border border-border bg-card p-4 shadow-sm">
          <div class="text-xs text-muted-foreground">Importe aprobado</div>
          <div class="mt-1 text-2xl font-semibold tracking-tight text-foreground cifra-tabular">
            {{ formatearImporte(resumen.totales.importe_aprobado) }}
          </div>
          <div class="mt-0.5 text-xs text-muted-foreground">Suma de transacciones APROBADAS</div>
        </div>
      </div>

      <div class="grid gap-4 lg:grid-cols-3">
        <div class="rounded-lg border border-border bg-card p-4 shadow-sm lg:col-span-2">
          <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 class="text-sm font-semibold text-foreground">Actividad por día</h2>
            <div class="flex items-center gap-4 text-xs text-muted-foreground">
              <span class="inline-flex items-center gap-1.5">
                <span class="h-2.5 w-2.5 rounded-xs bg-success" aria-hidden="true" />
                <span>Aprobadas</span>
              </span>
              <span class="inline-flex items-center gap-1.5">
                <span class="h-2.5 w-2.5 rounded-xs bg-destructive opacity-85" aria-hidden="true" />
                <span>Rechazadas</span>
              </span>
            </div>
          </div>
          <GraficaActividadDiaria :dias="serieDiaria" />
        </div>

        <div class="rounded-lg border border-border bg-card p-4 shadow-sm">
          <h2 class="mb-3 text-sm font-semibold text-foreground">Por tipo de operación</h2>
          <table class="w-full border-collapse text-sm">
            <thead>
              <tr class="border-b border-border bg-muted text-xs font-medium text-muted-foreground">
                <th class="px-2.5 py-2 text-left">Tipo</th>
                <th class="px-2.5 py-2 text-right">Total</th>
                <th class="px-2.5 py-2 text-right">% aprobado</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="tipo in resumen.por_tipo"
                :key="tipo.tipo_operacion"
                class="border-b border-border last:border-b-0"
              >
                <td class="px-2.5 py-2.5">
                  <span
                    class="inline-block rounded border border-info-border bg-info-muted px-1.5 py-0.5 text-[11px] font-medium text-info-muted-foreground"
                  >
                    {{ etiquetaTipoOperacion(tipo.tipo_operacion) }}
                  </span>
                </td>
                <td class="px-2.5 py-2.5 text-right cifra-tabular">
                  {{ tipo.total.toLocaleString("es-MX") }}
                </td>
                <td class="px-2.5 py-2.5 text-right cifra-tabular">
                  {{ formatearPorcentaje(tipo.aprobadas, tipo.total, 0) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <TablaIntegracionSistemas
        :sistemas="resumen.por_sistema"
        @seleccionar="abrirBitacoraSistema"
      />

      <ListaRechazosCodigo
        :codigos="resumen.por_codigo"
        @seleccionar="abrirBitacoraCodigo"
      />
    </template>
  </section>
</template>
