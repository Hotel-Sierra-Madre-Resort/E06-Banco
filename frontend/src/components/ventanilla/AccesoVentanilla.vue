<script setup lang="ts">
import { AlertCircle, KeyRound } from "lucide-vue-next";
import { ref } from "vue";

defineProps<{
  error: string | null;
}>();

const emit = defineEmits<{
  desbloquear: [clave: string];
}>();

const claveEntrada = ref("");

function manejarEnvio(): void {
  const limpia = claveEntrada.value.trim();
  if (!limpia) return;
  emit("desbloquear", limpia);
  claveEntrada.value = "";
}
</script>

<template>
  <div class="mx-auto max-w-md rounded-lg border border-border bg-card p-6 shadow-sm">
    <div class="flex items-start gap-3">
      <div
        class="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border bg-secondary text-foreground"
      >
        <KeyRound class="h-5 w-5" aria-hidden="true" />
      </div>
      <div class="space-y-1">
        <h2 class="text-base font-semibold text-foreground">Acceso a la ventanilla</h2>
        <p class="text-xs text-muted-foreground">
          Ingresa la clave del Banco para operar depósitos y retiros. Solo se conserva en esta
          pestaña y se borra al cerrarla.
        </p>
      </div>
    </div>

    <div
      v-if="error"
      role="alert"
      data-testid="error-ventanilla"
      class="mt-4 flex items-start gap-2 rounded-md border border-destructive-border bg-destructive-muted px-3 py-2.5 text-xs text-destructive-muted-foreground"
    >
      <AlertCircle class="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{{ error }}</span>
    </div>

    <form data-testid="form-clave-ventanilla" class="mt-4 space-y-3" @submit.prevent="manejarEnvio">
      <div class="space-y-1.5">
        <label for="clave-ventanilla" class="block text-xs font-medium text-foreground">
          Clave de ventanilla
        </label>
        <input
          id="clave-ventanilla"
          v-model="claveEntrada"
          data-testid="input-clave-ventanilla"
          type="password"
          autocomplete="off"
          required
          placeholder="Pega aquí la clave del Banco..."
          class="h-9 w-full rounded-md border border-border bg-background px-3 font-mono text-sm text-foreground placeholder:font-sans placeholder:text-muted-foreground focus:border-ring focus:outline-none"
        />
      </div>

      <button
        type="submit"
        data-testid="boton-desbloquear-ventanilla"
        :disabled="claveEntrada.trim().length === 0"
        class="inline-flex h-9 w-full items-center justify-center rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Abrir ventanilla
      </button>
    </form>
  </div>
</template>
