<script setup lang="ts">
import { AlertCircle, Check, Copy, Download, FileDown, Lock, RefreshCw } from "lucide-vue-next";
import { computed, nextTick, ref } from "vue";
import { RouterLink } from "vue-router";

import ModalComprobante from "@/components/bitacora/ModalComprobante.vue";
import GraficaEvolucionSaldo from "@/components/cuentas/GraficaEvolucionSaldo.vue";
import TablaMovimientosCuenta from "@/components/cuentas/TablaMovimientosCuenta.vue";
import { usarEstadoCuenta } from "@/composables/usarEstadoCuenta";
import { usarPortapapeles } from "@/composables/usarPortapapeles";
import { usarSalud, type EstadoSaludServicio } from "@/composables/usarSalud";
import { descargarCsvEstadoCuenta } from "@/lib/csv";
import {
  NOMBRES_SISTEMAS,
  formatearFechaCalendario,
  formatearFechaHoraTabla,
  formatearHoraActualizacion,
  formatearImporte,
} from "@/lib/formato";
import { calcularRangoDias, construirSerieSaldo } from "@/lib/series";

const ESTADOS_SALUD: Record<EstadoSaludServicio, { etiqueta: string; clasePunto: string }> = {
  en_linea: { etiqueta: "En línea", clasePunto: "bg-success" },
  degradado: { etiqueta: "Sin conexión", clasePunto: "bg-destructive" },
  verificando: { etiqueta: "Verificando…", clasePunto: "bg-muted-foreground animate-pulse" },
};

const { estadoSalud, verificarSalud } = usarSalud();
const {
  desde,
  hasta,
  todo,
  limite,
  folioUrl,
  cuenta,
  periodo,
  movimientos,
  total,
  cargando,
  error,
  noEncontrada,
  ultimaActualizacion,
  paginaActual,
  totalPaginas,
  hayPaginaAnterior,
  hayPaginaSiguiente,
  recargar,
  seleccionarDias,
  actualizarDesde,
  actualizarHasta,
  actualizarLimite,
  irPaginaAnterior,
  irPaginaSiguiente,
  seleccionarFolioUrl,
} = usarEstadoCuenta();

const { copiado: numeroCopiado, copiar: copiarNumero } = usarPortapapeles(1500);
const errorExportacion = ref<string | null>(null);
let disparadorPrevio: HTMLElement | null = null;

const indicadorSalud = computed(() => ESTADOS_SALUD[estadoSalud.value]);
const textoActualizacion = computed(() =>
  ultimaActualizacion.value
    ? `Actualizado ${formatearHoraActualizacion(ultimaActualizacion.value)}`
    : "",
);

const chipActivo = computed<"7" | "30" | "todo" | null>(() => {
  if (todo.value) return "todo";
  for (const [clave, dias] of [
    ["7", 7],
    ["30", 30],
  ] as const) {
    const rango = calcularRangoDias(dias);
    if (desde.value === rango.desde && hasta.value === rango.hasta) return clave;
  }
  return null;
});

const serieSaldo = computed(() => {
  if (!periodo.value) return [];
  return construirSerieSaldo(periodo.value.saldo_inicial, movimientos.value);
});

async function manejarActualizar(): Promise<void> {
  await Promise.all([recargar(), verificarSalud()]);
}

async function mostrarErrorExportacion(mensaje: string): Promise<void> {
  errorExportacion.value = null;
  await nextTick();
  errorExportacion.value = mensaje;
}

async function manejarDescargarCsv(): Promise<void> {
  if (!cuenta.value) return;
  errorExportacion.value = null;
  try {
    descargarCsvEstadoCuenta(cuenta.value.numero_cuenta, movimientos.value);
  } catch {
    await mostrarErrorExportacion("No se pudo descargar el archivo CSV.");
  }
}

async function manejarExportarPdf(): Promise<void> {
  if (!cuenta.value || !periodo.value) return;
  errorExportacion.value = null;
  try {
    const { exportarEstadoCuentaPdf } = await import("@/lib/pdf");
    exportarEstadoCuentaPdf(cuenta.value, periodo.value, movimientos.value, new Date());
  } catch {
    await mostrarErrorExportacion("No se pudo generar el PDF del estado de cuenta.");
  }
}

function abrirComprobante(folio: string): void {
  disparadorPrevio =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  seleccionarFolioUrl(folio);
}

function cerrarComprobante(): void {
  seleccionarFolioUrl(null);
  void nextTick(() => {
    disparadorPrevio?.focus();
    disparadorPrevio = null;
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
          Estado de cuenta
        </h1>
        <p class="text-sm text-muted-foreground">
          Movimientos aplicados a la cuenta en el periodo, con saldo inicial, abonos, cargos y saldo
          final.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <span v-if="textoActualizacion" class="text-xs text-muted-foreground">
          {{ textoActualizacion }}
        </span>
        <button
          type="button"
          class="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-accent"
          :disabled="cargando"
          @click="manejarActualizar"
        >
          <RefreshCw :class="['h-3.5 w-3.5', cargando && 'animate-spin']" aria-hidden="true" />
          <span>Actualizar</span>
        </button>
        <button
          type="button"
          data-testid="descargar-csv-estado"
          class="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-accent disabled:opacity-40"
          :disabled="!cuenta"
          @click="manejarDescargarCsv"
        >
          <Download class="h-3.5 w-3.5" aria-hidden="true" />
          <span>Descargar CSV</span>
        </button>
        <button
          type="button"
          data-testid="exportar-pdf-estado"
          class="inline-flex h-9 items-center gap-1.5 rounded-md border border-primary bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-40"
          :disabled="!cuenta || !periodo"
          @click="manejarExportarPdf"
        >
          <FileDown class="h-3.5 w-3.5" aria-hidden="true" />
          <span>Exportar PDF</span>
        </button>
      </div>
    </header>

    <div role="status" aria-live="polite" class="text-xs text-destructive">
      <span v-if="errorExportacion">{{ errorExportacion }}</span>
    </div>

    <div
      v-if="noEncontrada"
      class="rounded-lg border border-border bg-card p-8 text-center shadow-sm"
    >
      <h2 class="text-base font-semibold text-foreground">Cuenta no encontrada</h2>
      <p class="mt-1 text-sm text-muted-foreground">
        No existe una cuenta pública disponible con el número indicado.
      </p>
      <RouterLink
        to="/cuentas"
        class="mt-4 inline-flex h-9 items-center rounded-md border border-border bg-background px-4 text-xs font-medium text-foreground hover:bg-accent"
      >
        Volver a Cuentas
      </RouterLink>
    </div>

    <div
      v-else-if="error"
      role="alert"
      class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive-border bg-destructive-muted px-4 py-3 text-sm text-destructive-muted-foreground"
    >
      <div class="flex items-center gap-2">
        <AlertCircle class="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{{ error }}</span>
      </div>
      <button
        type="button"
        data-testid="reintentar-estado"
        class="rounded-md border border-destructive-border bg-card px-3 py-1 text-xs font-medium text-foreground hover:bg-accent"
        @click="manejarActualizar"
      >
        Reintentar
      </button>
    </div>

    <template v-if="cuenta && periodo">
      <div
        class="grid gap-4 rounded-lg border border-border bg-card p-5 shadow-sm md:grid-cols-[1fr_auto]"
      >
        <div>
          <div class="flex items-center gap-2">
            <span class="font-mono text-lg font-semibold text-foreground cifra-tabular">
              {{ cuenta.numero_cuenta }}
            </span>
            <button
              type="button"
              class="inline-flex h-7 w-7 items-center justify-center rounded border border-border text-muted-foreground hover:bg-accent hover:text-foreground"
              :aria-label="`Copiar número ${cuenta.numero_cuenta}`"
              @click="void copiarNumero(cuenta.numero_cuenta)"
            >
              <Check v-if="numeroCopiado" class="h-3.5 w-3.5 text-success" aria-hidden="true" />
              <Copy v-else class="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <div class="mt-0.5 text-sm font-medium text-foreground">{{ cuenta.titular }}</div>

          <dl class="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-4">
            <div>
              <dt class="text-muted-foreground">Tipo</dt>
              <dd class="mt-0.5 font-medium text-foreground">{{ cuenta.tipo_cliente }}</dd>
            </div>
            <div>
              <dt class="text-muted-foreground">Estatus</dt>
              <dd class="mt-0.5">
                <span
                  :class="[
                    'inline-block rounded border px-1.5 py-0.5 text-[11px] font-medium',
                    cuenta.estatus === 'ACTIVA'
                      ? 'border-success-border bg-success-muted text-success-muted-foreground'
                      : 'border-destructive-border bg-destructive-muted text-destructive-muted-foreground',
                  ]"
                >
                  {{ cuenta.estatus }}
                </span>
              </dd>
            </div>
            <div>
              <dt class="text-muted-foreground">Sistema</dt>
              <dd class="mt-0.5 font-medium text-foreground">
                {{
                  cuenta.sistema
                    ? `${cuenta.sistema} · ${NOMBRES_SISTEMAS[cuenta.sistema]}`
                    : "Común"
                }}
              </dd>
            </div>
            <div>
              <dt class="text-muted-foreground">Apertura</dt>
              <dd class="mt-0.5 font-medium text-foreground cifra-tabular">
                {{ formatearFechaCalendario(cuenta.fecha_apertura) }}
              </dd>
            </div>
          </dl>

          <RouterLink
            v-if="cuenta.transacciones_rechazadas > 0"
            :to="{ path: '/', query: { q: cuenta.numero_cuenta, estatus: 'RECHAZADA' } }"
            class="mt-3 inline-block text-xs text-destructive underline underline-offset-3"
          >
            Ver {{ cuenta.transacciones_rechazadas }} rechazos en la bitácora →
          </RouterLink>
        </div>

        <div class="md:text-right">
          <div class="text-xs text-muted-foreground">Saldo actual</div>
          <div class="mt-0.5 text-3xl font-semibold tracking-tight text-foreground cifra-tabular">
            {{ formatearImporte(cuenta.saldo) }}
          </div>
          <div class="mt-1 text-xs text-muted-foreground">
            Último movimiento: {{ formatearFechaHoraTabla(cuenta.ultimo_movimiento) }}
          </div>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="chip-estado-7"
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
          data-testid="chip-estado-30"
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
          data-testid="chip-estado-todo"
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
          <label for="estado-desde">Del</label>
          <input
            id="estado-desde"
            type="date"
            :value="desde"
            class="h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground"
            @change="(e) => actualizarDesde((e.target as HTMLInputElement).value)"
          />
          <label for="estado-hasta">al</label>
          <input
            id="estado-hasta"
            type="date"
            :value="hasta"
            class="h-8 rounded-md border border-border bg-background px-2 text-xs text-foreground"
            @change="(e) => actualizarHasta((e.target as HTMLInputElement).value)"
          />
        </div>
      </div>

      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div class="rounded-lg border border-border bg-card p-4 shadow-sm">
          <div class="text-xs text-muted-foreground">Saldo inicial</div>
          <div class="mt-1 text-2xl font-semibold tracking-tight text-foreground cifra-tabular">
            {{ formatearImporte(periodo.saldo_inicial) }}
          </div>
          <div class="mt-0.5 text-xs text-muted-foreground">
            {{ periodo.desde ? `al ${formatearFechaCalendario(periodo.desde)}` : "de apertura" }}
          </div>
        </div>

        <div class="rounded-lg border border-border bg-card p-4 shadow-sm">
          <div class="text-xs text-muted-foreground">Abonos</div>
          <div class="mt-1 text-2xl font-semibold tracking-tight text-success cifra-tabular">
            +{{ formatearImporte(periodo.abonos) }}
          </div>
          <div class="mt-0.5 text-xs text-muted-foreground">Entradas en el periodo</div>
        </div>

        <div class="rounded-lg border border-border bg-card p-4 shadow-sm">
          <div class="text-xs text-muted-foreground">Cargos</div>
          <div class="mt-1 text-2xl font-semibold tracking-tight text-destructive cifra-tabular">
            −{{ formatearImporte(periodo.cargos) }}
          </div>
          <div class="mt-0.5 text-xs text-muted-foreground">Salidas en el periodo</div>
        </div>

        <div class="rounded-lg border border-border bg-card p-4 shadow-sm">
          <div class="text-xs text-muted-foreground">Saldo final</div>
          <div class="mt-1 text-2xl font-semibold tracking-tight text-foreground cifra-tabular">
            {{ formatearImporte(periodo.saldo_final) }}
          </div>
          <div class="mt-0.5 text-xs text-muted-foreground">
            {{ periodo.hasta ? `al ${formatearFechaCalendario(periodo.hasta)}` : "al corte actual" }}
          </div>
        </div>
      </div>

      <div class="rounded-lg border border-border bg-card p-4 shadow-sm">
        <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-sm font-semibold text-foreground">Evolución del saldo</h2>
          <span class="text-xs text-muted-foreground">saldo_resultante de cada movimiento</span>
        </div>
        <GraficaEvolucionSaldo :puntos="serieSaldo" />
      </div>

      <TablaMovimientosCuenta
        :movimientos="movimientos"
        :total="total"
        :limite="limite"
        :pagina-actual="paginaActual"
        :total-paginas="totalPaginas"
        :hay-pagina-anterior="hayPaginaAnterior"
        :hay-pagina-siguiente="hayPaginaSiguiente"
        :cargando="cargando"
        @abrir-folio="abrirComprobante"
        @cambiar-limite="actualizarLimite"
        @anterior="irPaginaAnterior"
        @siguiente="irPaginaSiguiente"
      />
    </template>

    <ModalComprobante :folio-operacion="folioUrl" @cerrar="cerrarComprobante" />
  </section>
</template>
