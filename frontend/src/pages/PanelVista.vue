<script setup lang="ts">
import { AlertCircle, Lightbulb, Lock, RefreshCw } from "lucide-vue-next";
import { computed } from "vue";
import { useRouter } from "vue-router";

import type { ResumenPorSistema } from "@/api/resumen";
import type { CodigoRechazo } from "@/api/transacciones";
import GraficaActividadDiaria from "@/components/panel/GraficaActividadDiaria.vue";
import { usarResumen } from "@/composables/usarResumen";
import { usarSalud, type EstadoSaludServicio } from "@/composables/usarSalud";
import {
  NOMBRES_SISTEMAS,
  etiquetaTipoOperacion,
  formatearFechaHoraTabla,
  formatearFechaRelativa,
  formatearHoraActualizacion,
  formatearImporte,
  formatearPorcentaje,
} from "@/lib/formato";
import { pistaRechazo } from "@/lib/rechazos";
import { calcularRangoDias, completarSerieDiaria } from "@/lib/series";

const router = useRouter();

const ESTADOS_SALUD: Record<EstadoSaludServicio, { etiqueta: string; clasePunto: string }> = {
  en_linea: { etiqueta: "En línea", clasePunto: "bg-success" },
  degradado: { etiqueta: "Sin conexión", clasePunto: "bg-destructive" },
  verificando: { etiqueta: "Verificando…", clasePunto: "bg-muted-foreground animate-pulse" },
};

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

const maximoRechazosCodigo = computed(() => {
  const lista = resumen.value?.por_codigo ?? [];
  return Math.max(1, ...lista.map((c) => c.total));
});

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

function porcentajeRechazo(fila: ResumenPorSistema): number {
  if (fila.total <= 0) return 0;
  return (fila.rechazadas / fila.total) * 100;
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
          class="h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground"
          @change="(e) => actualizarDesde((e.target as HTMLInputElement).value)"
        />
        <label for="panel-hasta">al</label>
        <input
          id="panel-hasta"
          data-testid="input-panel-hasta"
          type="date"
          :value="rango.hasta"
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

      <div class="overflow-hidden rounded-lg border border-border bg-card shadow-sm">
        <div class="flex flex-wrap items-center justify-between gap-2 px-4 pt-3.5 pb-2">
          <h2 class="text-sm font-semibold text-foreground">Integración por sistema</h2>
          <span class="text-xs text-muted-foreground">Clic en un sistema → bitácora filtrada</span>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full border-collapse text-sm">
            <thead>
              <tr class="border-y border-border bg-muted text-xs font-medium text-muted-foreground">
                <th class="px-3 py-2 text-left">Sistema</th>
                <th class="px-3 py-2 text-right">Transacciones</th>
                <th class="px-3 py-2 text-right">Aprobadas</th>
                <th class="px-3 py-2 text-right">Rechazadas</th>
                <th class="px-3 py-2 text-left">% rechazo</th>
                <th class="px-3 py-2 text-left">Código frecuente</th>
                <th class="px-3 py-2 text-right">Importe aprobado</th>
                <th class="px-3 py-2 text-left">Última actividad</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="fila in resumen.por_sistema"
                :key="fila.sistema_solicitante ?? 'SIN_SISTEMA'"
                :data-testid="`fila-sistema-${fila.sistema_solicitante ?? 'null'}`"
                class="cursor-pointer border-b border-border transition-colors last:border-b-0 hover:bg-accent"
                tabindex="0"
                @click="abrirBitacoraSistema(fila)"
                @keydown.enter.prevent="abrirBitacoraSistema(fila)"
              >
                <td class="px-3 py-2.5">
                  <div class="font-semibold text-foreground">
                    {{ fila.sistema_solicitante ?? "Sin sistema" }}
                  </div>
                  <div class="text-xs text-muted-foreground">
                    {{
                      fila.sistema_solicitante
                        ? NOMBRES_SISTEMAS[fila.sistema_solicitante]
                        : "Solicitudes R06 sin sistema válido"
                    }}
                  </div>
                </td>
                <td class="px-3 py-2.5 text-right cifra-tabular">{{ fila.total }}</td>
                <td class="px-3 py-2.5 text-right text-success cifra-tabular">
                  {{ fila.aprobadas }}
                </td>
                <td class="px-3 py-2.5 text-right text-destructive cifra-tabular">
                  {{ fila.rechazadas }}
                </td>
                <td class="px-3 py-2.5">
                  <template v-if="fila.total > 0">
                    <span
                      class="mr-2 inline-block h-1.5 w-20 overflow-hidden rounded-full bg-muted align-middle"
                    >
                      <span
                        class="block h-full bg-destructive"
                        :style="{ width: `${porcentajeRechazo(fila)}%` }"
                      />
                    </span>
                    <span class="cifra-tabular">{{ porcentajeRechazo(fila).toFixed(0) }} %</span>
                  </template>
                  <span v-else class="text-xs text-muted-foreground">—</span>
                </td>
                <td class="px-3 py-2.5">
                  <span
                    v-if="fila.codigo_rechazo_frecuente"
                    class="inline-block rounded border border-destructive-border bg-destructive-muted px-1.5 py-0.5 font-mono text-xs font-medium text-destructive-muted-foreground"
                  >
                    {{ fila.codigo_rechazo_frecuente }}
                  </span>
                  <span v-else class="text-xs text-muted-foreground">—</span>
                </td>
                <td class="px-3 py-2.5 text-right cifra-tabular">
                  {{ formatearImporte(fila.importe_aprobado) }}
                </td>
                <td
                  class="px-3 py-2.5 text-xs"
                  :class="fila.ultima_actividad ? 'text-foreground' : 'text-muted-foreground'"
                  :title="
                    fila.ultima_actividad
                      ? `${formatearFechaHoraTabla(fila.ultima_actividad)} (Hermosillo)`
                      : undefined
                  "
                >
                  {{
                    fila.ultima_actividad
                      ? formatearFechaRelativa(fila.ultima_actividad)
                      : "Sin actividad"
                  }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="rounded-lg border border-border bg-card p-4 shadow-sm">
        <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-sm font-semibold text-foreground">Rechazos por código</h2>
          <span class="text-xs text-muted-foreground">
            Con pista de corrección · clic → bitácora filtrada
          </span>
        </div>

        <div class="divide-y divide-border">
          <button
            v-for="item in resumen.por_codigo"
            :key="item.codigo_rechazo"
            type="button"
            :data-testid="`fila-codigo-${item.codigo_rechazo}`"
            class="grid w-full grid-cols-[44px_1fr_44px] items-center gap-3 py-2.5 text-left transition-colors hover:bg-accent/60"
            @click="abrirBitacoraCodigo(item.codigo_rechazo)"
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
  </section>
</template>
