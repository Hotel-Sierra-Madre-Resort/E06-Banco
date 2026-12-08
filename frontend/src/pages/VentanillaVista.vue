<script setup lang="ts">
import { AlertCircle, AlertTriangle, LogOut } from "lucide-vue-next";
import { computed, ref } from "vue";

import type { TipoAjuste } from "@/api/ajustes";
import type { ResumenCuenta } from "@/api/cuentas";
import InsigniasVista from "@/components/layout/InsigniasVista.vue";
import AccesoVentanilla from "@/components/ventanilla/AccesoVentanilla.vue";
import BuscadorCuentaVentanilla from "@/components/ventanilla/BuscadorCuentaVentanilla.vue";
import ComprobanteAjuste from "@/components/ventanilla/ComprobanteAjuste.vue";
import { usarSalud } from "@/composables/usarSalud";
import { usarVentanilla } from "@/composables/usarVentanilla";
import { etiquetaTipoOperacion, formatearImporte } from "@/lib/formato";

const IMPORTE_VALIDO_RE = /^\d+(?:\.\d{1,2})?$/;
const LIMITE_IMPORTE = 10_000_000_000;

const { estadoSalud } = usarSalud();
const {
  autenticado,
  enviando,
  resultado,
  error,
  guardarClave,
  cerrarVentanilla,
  limpiarResultado,
  enviarAjuste,
} = usarVentanilla();

const cuentaSeleccionada = ref<ResumenCuenta | null>(null);
const tipo = ref<TipoAjuste>("DEPOSITO");
const importeTexto = ref("");
const concepto = ref("");
const confirmando = ref(false);

const importeNumerico = computed(() => {
  const limpio = importeTexto.value.trim();
  if (!IMPORTE_VALIDO_RE.test(limpio)) return null;
  const valor = Number(limpio);
  if (!Number.isFinite(valor) || valor <= 0 || valor >= LIMITE_IMPORTE) return null;
  return Math.round(valor * 100) / 100;
});

const conceptoLimpio = computed(() => concepto.value.trim());

const formularioValido = computed(
  () =>
    cuentaSeleccionada.value !== null &&
    importeNumerico.value !== null &&
    conceptoLimpio.value.length >= 1 &&
    conceptoLimpio.value.length <= 100,
);

const saldoEsperado = computed(() => {
  if (!cuentaSeleccionada.value || importeNumerico.value === null) return null;
  const saldoCentavos = Math.round(cuentaSeleccionada.value.saldo * 100);
  const importeCentavos = Math.round(importeNumerico.value * 100);
  const resultanteCentavos =
    tipo.value === "DEPOSITO" ? saldoCentavos + importeCentavos : saldoCentavos - importeCentavos;
  return resultanteCentavos / 100;
});

const motivoRechazoPrevisto = computed<"R01" | "R03" | null>(() => {
  if (!cuentaSeleccionada.value) return null;
  if (cuentaSeleccionada.value.estatus === "INACTIVA") return "R01";
  if (tipo.value === "RETIRO" && saldoEsperado.value !== null && saldoEsperado.value < 0) {
    return "R03";
  }
  return null;
});

const textoSaldoEsperado = computed(() => {
  if (motivoRechazoPrevisto.value === "R01") return "Sin cambios (cuenta inactiva)";
  if (motivoRechazoPrevisto.value === "R03") return "Sin cambios (fondos insuficientes)";
  return formatearImporte(saldoEsperado.value);
});

const errorImporte = computed(() => {
  if (importeTexto.value.trim() === "" || importeNumerico.value !== null) return null;
  return "Ingresa un importe mayor a 0 con máximo 2 decimales.";
});

const advertenciaOperacion = computed(() => {
  if (motivoRechazoPrevisto.value === "R01") {
    return "Esta cuenta está INACTIVA; el ajuste quedará registrado como rechazado (R01).";
  }
  if (motivoRechazoPrevisto.value === "R03") {
    return "El retiro supera el saldo actual; quedará registrado como rechazado (R03).";
  }
  return null;
});

function manejarSeleccionCuenta(cuenta: ResumenCuenta | null): void {
  cuentaSeleccionada.value = cuenta;
  confirmando.value = false;
  limpiarResultado();
}

function revisarAjuste(): void {
  if (!formularioValido.value) return;
  limpiarResultado();
  confirmando.value = true;
}

async function confirmarAjuste(): Promise<void> {
  if (!cuentaSeleccionada.value || importeNumerico.value === null || !conceptoLimpio.value) {
    return;
  }
  const detalle = await enviarAjuste({
    numero_cuenta: cuentaSeleccionada.value.numero_cuenta,
    tipo: tipo.value,
    importe: importeNumerico.value,
    concepto: conceptoLimpio.value,
  });

  if (detalle) {
    confirmando.value = false;
    const saldoNuevo = detalle.movimientos[0]?.saldo_resultante;
    if (detalle.estatus === "APROBADA" && saldoNuevo !== undefined && cuentaSeleccionada.value) {
      cuentaSeleccionada.value = {
        ...cuentaSeleccionada.value,
        saldo: saldoNuevo,
      };
    }
  }
}

function iniciarNuevoAjuste(): void {
  limpiarResultado();
  confirmando.value = false;
  importeTexto.value = "";
  concepto.value = "";
}

function manejarCerrarVentanilla(): void {
  cerrarVentanilla();
  iniciarNuevoAjuste();
  cuentaSeleccionada.value = null;
  tipo.value = "DEPOSITO";
}
</script>

<template>
  <section class="space-y-5">
    <header class="flex flex-wrap items-end justify-between gap-4">
      <div class="space-y-1.5">
        <InsigniasVista :estado-salud="estadoSalud" :solo-lectura="false" />

        <h1 class="text-2xl leading-8 font-semibold tracking-[-0.02em] text-foreground">
          Ventanilla del Banco
        </h1>
        <p class="text-sm text-muted-foreground">
          Depósitos y retiros directos operados por el Banco sobre cuentas existentes.
        </p>
      </div>

      <button
        v-if="autenticado"
        type="button"
        data-testid="boton-cerrar-ventanilla"
        class="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent"
        @click="manejarCerrarVentanilla"
      >
        <LogOut class="h-3.5 w-3.5" aria-hidden="true" />
        <span>Cerrar ventanilla</span>
      </button>
    </header>

    <AccesoVentanilla v-if="!autenticado" :error="error" @desbloquear="guardarClave" />

    <div v-else class="space-y-5">
      <ComprobanteAjuste
        v-if="resultado"
        :detalle="resultado"
        @nuevo="iniciarNuevoAjuste"
      />

      <div
        v-else
        class="mx-auto max-w-2xl space-y-5 rounded-lg border border-border bg-card p-5 shadow-sm"
      >
        <div class="space-y-1.5">
          <span class="block text-xs font-medium text-foreground">Cuenta</span>
          <BuscadorCuentaVentanilla
            :cuenta-seleccionada="cuentaSeleccionada"
            :deshabilitado="enviando || confirmando"
            @seleccionar="manejarSeleccionCuenta"
          />
        </div>

        <fieldset :disabled="confirmando || enviando" class="space-y-4">
          <div class="space-y-1.5">
            <span class="block text-xs font-medium text-foreground">Tipo de ajuste</span>
            <div class="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                data-testid="tipo-deposito"
                :aria-pressed="tipo === 'DEPOSITO' ? 'true' : 'false'"
                :class="[
                  'h-10 rounded-md border text-sm font-medium transition-colors',
                  tipo === 'DEPOSITO'
                    ? 'border-success-border bg-success-muted text-success-muted-foreground'
                    : 'border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground',
                ]"
                @click="tipo = 'DEPOSITO'"
              >
                Depósito
              </button>
              <button
                type="button"
                data-testid="tipo-retiro"
                :aria-pressed="tipo === 'RETIRO' ? 'true' : 'false'"
                :class="[
                  'h-10 rounded-md border text-sm font-medium transition-colors',
                  tipo === 'RETIRO'
                    ? 'border-destructive-border bg-destructive-muted text-destructive-muted-foreground'
                    : 'border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground',
                ]"
                @click="tipo = 'RETIRO'"
              >
                Retiro
              </button>
            </div>
          </div>

          <div class="grid gap-4 sm:grid-cols-2">
            <div class="space-y-1.5">
              <label for="ajuste-importe" class="block text-xs font-medium text-foreground">
                Importe (MXN)
              </label>
              <input
                id="ajuste-importe"
                v-model="importeTexto"
                data-testid="input-importe"
                type="text"
                inputmode="decimal"
                placeholder="0.00"
                :aria-invalid="errorImporte ? 'true' : undefined"
                :aria-describedby="errorImporte ? 'error-ajuste-importe' : undefined"
                class="cifra-tabular h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none disabled:opacity-60"
              />
              <p
                v-if="errorImporte"
                id="error-ajuste-importe"
                data-testid="error-importe"
                class="text-xs text-destructive-muted-foreground"
              >
                {{ errorImporte }}
              </p>
            </div>

            <div class="space-y-1.5">
              <label for="ajuste-concepto" class="block text-xs font-medium text-foreground">
                Concepto (obligatorio)
              </label>
              <input
                id="ajuste-concepto"
                v-model="concepto"
                data-testid="input-concepto"
                type="text"
                maxlength="100"
                placeholder="Ej. Recarga de fondos para pruebas"
                class="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none disabled:opacity-60"
              />
            </div>
          </div>
        </fieldset>

        <div
          v-if="advertenciaOperacion"
          role="status"
          class="flex items-start gap-2 rounded-md border border-warning-border bg-warning-muted px-3 py-2.5 text-xs text-warning-muted-foreground"
        >
          <AlertTriangle class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{{ advertenciaOperacion }}</span>
        </div>

        <div
          v-if="error"
          role="alert"
          data-testid="error-ventanilla"
          class="flex items-start gap-2 rounded-md border border-destructive-border bg-destructive-muted px-3 py-2.5 text-xs text-destructive-muted-foreground"
        >
          <AlertCircle class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{{ error }}</span>
        </div>

        <div v-if="!confirmando" class="flex justify-end">
          <button
            type="button"
            data-testid="boton-revisar-ajuste"
            :disabled="!formularioValido || enviando"
            class="inline-flex h-9 items-center rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            @click="revisarAjuste"
          >
            Revisar ajuste
          </button>
        </div>

        <div
          v-else-if="cuentaSeleccionada && importeNumerico !== null"
          data-testid="panel-confirmacion"
          class="space-y-3 rounded-md border border-border bg-muted/40 p-4"
        >
          <h2 class="text-sm font-semibold text-foreground">Confirmar operación</h2>
          <dl class="grid gap-2 text-xs sm:grid-cols-2">
            <div>
              <dt class="text-muted-foreground">Cuenta</dt>
              <dd class="font-mono font-medium text-foreground">
                {{ cuentaSeleccionada.numero_cuenta }}
              </dd>
            </div>
            <div>
              <dt class="text-muted-foreground">Titular</dt>
              <dd class="font-medium text-foreground">{{ cuentaSeleccionada.titular }}</dd>
            </div>
            <div>
              <dt class="text-muted-foreground">Operación e importe</dt>
              <dd class="cifra-tabular font-semibold text-foreground">
                {{ etiquetaTipoOperacion(tipo) }} · {{ formatearImporte(importeNumerico) }}
              </dd>
            </div>
            <div>
              <dt class="text-muted-foreground">Saldo resultante esperado</dt>
              <dd class="cifra-tabular font-semibold text-foreground">
                {{ textoSaldoEsperado }}
              </dd>
            </div>
          </dl>

          <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              data-testid="boton-editar-ajuste"
              :disabled="enviando"
              class="inline-flex h-9 items-center rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
              @click="confirmando = false"
            >
              Editar
            </button>
            <button
              type="button"
              data-testid="boton-confirmar-ajuste"
              :disabled="enviando"
              class="inline-flex h-9 items-center rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              @click="confirmarAjuste"
            >
              {{ enviando ? "Procesando…" : "Confirmar ajuste" }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
