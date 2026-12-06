<script setup lang="ts">
import { AlertCircle, Check, Copy, FileDown, X } from "lucide-vue-next";
import { computed, nextTick, onScopeDispose, ref, watch } from "vue";

import {
  ErrorServicio,
  obtenerDetalleTransaccion,
  type DetalleTransaccion,
} from "@/api/transacciones";
import FormatoFR0603 from "@/components/bitacora/FormatoFR0603.vue";
import FormatoFR0604 from "@/components/bitacora/FormatoFR0604.vue";
import { usarPortapapeles } from "@/composables/usarPortapapeles";
import { etiquetaTipoMovimiento, formatearImporte } from "@/lib/formato";

type PestanaFormato = "FR06-04" | "FR06-03";

const PESTANAS: readonly { id: PestanaFormato; testId: string; etiqueta: string }[] = [
  { id: "FR06-04", testId: "tab-fr0604", etiqueta: "FR06-04 · Comprobante de Transacción" },
  { id: "FR06-03", testId: "tab-fr0603", etiqueta: "FR06-03 · Solicitud de Transferencia" },
];

const props = defineProps<{
  folioOperacion: string | null;
}>();

const emit = defineEmits<{
  cerrar: [];
}>();

const detalle = ref<DetalleTransaccion | null>(null);
const cargando = ref(false);
const error = ref<string | null>(null);
const errorPdf = ref<string | null>(null);
const {
  copiado: folioCopiado,
  fallido: folioFallido,
  copiar: copiarTextoFolio,
  reiniciar: reiniciarCopiaFolio,
} = usarPortapapeles(1500);
const etiquetaCopiaFolio = computed(() => {
  if (folioCopiado.value) return "Copiado";
  if (folioFallido.value) return "No se pudo copiar";
  return "Copiar folio";
});
const avisoCopiaFolio = computed(() => {
  if (folioCopiado.value) return "Folio copiado";
  if (folioFallido.value) return "No se pudo copiar el folio";
  return "";
});
const pestanaActiva = ref<PestanaFormato>("FR06-04");
const botonCerrarRef = ref<HTMLButtonElement | null>(null);
const dialogoRef = ref<HTMLElement | null>(null);

let controladorActivo: AbortController | null = null;
let overflowPrevio: string | null = null;
let scrollBloqueado = false;

const SELECTOR_ENFOCABLES =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function bloquearScrollBody(): void {
  if (typeof document === "undefined" || scrollBloqueado) return;
  overflowPrevio = document.body.style.overflow;
  document.body.style.overflow = "hidden";
  scrollBloqueado = true;
}

function restaurarScrollBody(): void {
  if (typeof document === "undefined" || !scrollBloqueado) return;
  document.body.style.overflow = overflowPrevio ?? "";
  overflowPrevio = null;
  scrollBloqueado = false;
}

function cancelarCarga(): void {
  if (controladorActivo) {
    controladorActivo.abort();
    controladorActivo = null;
  }
}

async function cargarDetalle(folio: string): Promise<void> {
  cancelarCarga();
  const controlador = new AbortController();
  controladorActivo = controlador;

  cargando.value = true;
  error.value = null;
  errorPdf.value = null;
  detalle.value = null;
  pestanaActiva.value = "FR06-04";

  try {
    const resultado = await obtenerDetalleTransaccion(folio, controlador.signal);
    if (controladorActivo !== controlador) return;
    detalle.value = resultado;
  } catch (causa) {
    if (causa instanceof DOMException && causa.name === "AbortError") {
      return;
    }
    if (controladorActivo !== controlador) return;

    error.value =
      causa instanceof ErrorServicio
        ? causa.message
        : "No se pudo consultar el detalle de la transacción.";
  } finally {
    if (controladorActivo === controlador) {
      cargando.value = false;
    }
  }
}

function atraparFocoTab(evento: KeyboardEvent): void {
  if (!dialogoRef.value) return;

  const enfocables = Array.from(
    dialogoRef.value.querySelectorAll<HTMLElement>(SELECTOR_ENFOCABLES),
  );
  if (enfocables.length === 0) return;

  const primero = enfocables[0];
  const ultimo = enfocables[enfocables.length - 1];
  const activo = document.activeElement;
  const dentroDelModal = activo instanceof HTMLElement && dialogoRef.value.contains(activo);

  if (evento.shiftKey && (!dentroDelModal || activo === primero)) {
    evento.preventDefault();
    ultimo.focus();
  } else if (!evento.shiftKey && (!dentroDelModal || activo === ultimo)) {
    evento.preventDefault();
    primero.focus();
  }
}

function manejarTeclado(evento: KeyboardEvent): void {
  if (props.folioOperacion === null) return;

  if (evento.key === "Escape") {
    emit("cerrar");
  } else if (evento.key === "Tab") {
    atraparFocoTab(evento);
  }
}

async function manejarCopiarFolio(): Promise<void> {
  if (!props.folioOperacion) return;
  await copiarTextoFolio(props.folioOperacion);
}

async function manejarExportarPdf(): Promise<void> {
  if (!detalle.value) return;

  errorPdf.value = null;
  try {
    const { exportarFR0603Pdf, exportarFR0604Pdf } = await import("@/lib/pdf");
    if (pestanaActiva.value === "FR06-04") {
      exportarFR0604Pdf(detalle.value);
    } else {
      exportarFR0603Pdf(detalle.value);
    }
  } catch {
    errorPdf.value = "No se pudo generar el PDF del formato.";
  }
}

watch(
  () => props.folioOperacion,
  async (nuevoFolio, anteriorFolio) => {
    reiniciarCopiaFolio();
    if (nuevoFolio) {
      window.addEventListener("keydown", manejarTeclado);
      bloquearScrollBody();
      void cargarDetalle(nuevoFolio);
      await nextTick();
      botonCerrarRef.value?.focus();
    } else if (anteriorFolio) {
      window.removeEventListener("keydown", manejarTeclado);
      restaurarScrollBody();
      cancelarCarga();
      cargando.value = false;
      detalle.value = null;
      error.value = null;
    }
  },
  { immediate: true },
);

onScopeDispose(() => {
  window.removeEventListener("keydown", manejarTeclado);
  restaurarScrollBody();
  cancelarCarga();
});
</script>

<template>
  <div
    v-if="folioOperacion"
    data-testid="backdrop-modal"
    class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]"
    @click.self="emit('cerrar')"
  >
    <div
      ref="dialogoRef"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-modal-comprobante"
      class="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-border bg-background shadow-lg"
    >
      <header class="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
        <div>
          <div class="flex flex-wrap items-center gap-2">
            <p class="font-mono text-xs text-muted-foreground">{{ folioOperacion }}</p>
            <span class="sr-only" role="status">{{ avisoCopiaFolio }}</span>
            <button
              type="button"
              data-testid="boton-copiar-folio-modal"
              class="inline-flex h-6 items-center gap-1 rounded border border-border bg-secondary px-1.5 text-[11px] font-medium text-secondary-foreground transition-colors hover:bg-accent"
              @click="manejarCopiarFolio"
            >
              <Check v-if="folioCopiado" class="h-3 w-3 text-success" aria-hidden="true" />
              <AlertCircle
                v-else-if="folioFallido"
                class="h-3 w-3 text-destructive"
                aria-hidden="true"
              />
              <Copy v-else class="h-3 w-3" aria-hidden="true" />
              <span>{{ etiquetaCopiaFolio }}</span>
            </button>
          </div>
          <h2 id="titulo-modal-comprobante" class="text-base font-semibold text-foreground">
            Comprobante y solicitud de transacción
          </h2>
        </div>

        <button
          ref="botonCerrarRef"
          type="button"
          data-testid="cerrar-modal"
          aria-label="Cerrar ventana de detalle"
          class="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          @click="emit('cerrar')"
        >
          <X class="h-4 w-4" aria-hidden="true" />
        </button>
      </header>

      <div class="flex-1 space-y-4 overflow-y-auto px-5 py-4">
        <div v-if="cargando" class="space-y-3 animate-pulse">
          <div class="h-24 rounded-md bg-muted" />
          <div class="h-32 rounded-md bg-muted" />
        </div>

        <div
          v-else-if="error"
          role="alert"
          class="flex items-start gap-2.5 rounded-md border border-destructive-border bg-destructive-muted p-3.5 text-sm text-destructive-muted-foreground"
        >
          <AlertCircle class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{{ error }}</span>
        </div>

        <template v-else-if="detalle">
          <div
            v-if="detalle.estatus === 'RECHAZADA'"
            role="status"
            class="flex items-start gap-2.5 rounded-md border border-destructive-border bg-destructive-muted px-3.5 py-2.5 text-xs text-destructive-muted-foreground"
          >
            <AlertCircle class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <p class="font-semibold">
                {{
                  detalle.codigo_rechazo
                    ? `Operación rechazada · ${detalle.codigo_rechazo}`
                    : "Operación rechazada"
                }}
              </p>
              <p v-if="detalle.motivo_rechazo" class="mt-0.5">{{ detalle.motivo_rechazo }}</p>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Formatos oficiales Pr8"
            class="inline-flex w-full rounded-md border border-border bg-muted p-1"
          >
            <button
              v-for="pestana in PESTANAS"
              :key="pestana.id"
              type="button"
              role="tab"
              :data-testid="pestana.testId"
              :aria-selected="pestanaActiva === pestana.id ? 'true' : 'false'"
              :class="[
                'flex-1 rounded px-3 py-1.5 text-xs font-medium transition-colors',
                pestanaActiva === pestana.id
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              ]"
              @click="pestanaActiva = pestana.id"
            >
              {{ pestana.etiqueta }}
            </button>
          </div>

          <FormatoFR0604 v-if="pestanaActiva === 'FR06-04'" :detalle="detalle" />
          <FormatoFR0603 v-else :detalle="detalle" />

          <section class="space-y-2">
            <h3 class="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
              Movimientos generados
            </h3>

            <div
              v-if="detalle.movimientos.length === 0"
              class="rounded-md border border-border bg-muted/40 px-3.5 py-3 text-xs text-muted-foreground"
            >
              <p class="font-medium text-foreground">Sin movimientos</p>
              <p class="mt-0.5">
                {{
                  detalle.estatus === "RECHAZADA"
                    ? "Una transacción rechazada no genera movimientos."
                    : "No hay movimientos asociados a esta operación."
                }}
              </p>
            </div>

            <div v-else class="overflow-x-auto rounded-md border border-border">
              <table class="w-full border-collapse text-left text-xs">
                <thead>
                  <tr class="border-b border-border bg-muted/50 text-muted-foreground">
                    <th scope="col" class="px-3 py-2 font-medium">Tipo</th>
                    <th scope="col" class="px-3 py-2 font-medium">Cuenta</th>
                    <th scope="col" class="px-3 py-2 text-right font-medium">Importe</th>
                    <th scope="col" class="px-3 py-2 text-right font-medium">Saldo resultante</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-border bg-card">
                  <tr
                    v-for="(movimiento, indice) in detalle.movimientos"
                    :key="`${movimiento.tipo_movimiento}-${movimiento.numero_cuenta}-${indice}`"
                  >
                    <td class="px-3 py-2 font-medium text-foreground">
                      {{ etiquetaTipoMovimiento(movimiento.tipo_movimiento) }}
                    </td>
                    <td class="px-3 py-2 font-mono text-muted-foreground">
                      {{ movimiento.numero_cuenta }}
                    </td>
                    <td class="cifra-tabular px-3 py-2 text-right font-medium text-foreground">
                      {{ formatearImporte(movimiento.importe) }}
                    </td>
                    <td class="cifra-tabular px-3 py-2 text-right text-muted-foreground">
                      {{ formatearImporte(movimiento.saldo_resultante) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </template>
      </div>

      <footer
        class="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/20 px-5 py-3"
      >
        <p v-if="errorPdf" class="text-xs font-medium text-destructive-muted-foreground">
          {{ errorPdf }}
        </p>
        <span v-else class="text-xs text-muted-foreground">
          Formato activo: {{ pestanaActiva }}
        </span>

        <div class="flex items-center gap-2">
          <button
            type="button"
            class="inline-flex h-9 items-center rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent"
            @click="emit('cerrar')"
          >
            Cerrar
          </button>

          <button
            type="button"
            data-testid="boton-pdf-modal"
            :disabled="!detalle || cargando"
            class="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            @click="manejarExportarPdf"
          >
            <FileDown class="h-3.5 w-3.5" aria-hidden="true" />
            <span>Exportar PDF</span>
          </button>
        </div>
      </footer>
    </div>
  </div>
</template>
