<script setup lang="ts">
import { Menu, Moon, Sun } from "lucide-vue-next";
import { RouterLink } from "vue-router";

import { usarTema } from "@/composables/usarTema";

export interface Miga {
  etiqueta: string;
  to?: string;
}

defineProps<{
  migas: readonly Miga[];
  menuAbierto: boolean;
}>();

const emit = defineEmits<{
  alternarMenu: [];
}>();

const { esOscuro, alternarTema } = usarTema();
</script>

<template>
  <header
    class="flex h-14 shrink-0 items-center justify-between border-b border-border bg-background px-4 lg:px-6"
  >
    <div class="flex items-center gap-3">
      <button
        type="button"
        data-testid="boton-menu-movil"
        class="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card text-foreground hover:bg-accent lg:hidden"
        aria-label="Abrir menú de navegación"
        :aria-expanded="menuAbierto ? 'true' : 'false'"
        @click="emit('alternarMenu')"
      >
        <Menu class="h-4 w-4" aria-hidden="true" />
      </button>

      <nav class="flex items-center gap-2 text-sm" aria-label="Ubicación">
        <span
          class="inline-flex items-center gap-1.5 rounded-md border border-border bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground"
        >
          <span class="h-1.5 w-1.5 rounded-full bg-module" aria-hidden="true" />
          <span>Banco</span>
        </span>
        <template v-for="(miga, indice) in migas" :key="`${indice}-${miga.etiqueta}`">
          <span class="text-muted-foreground" aria-hidden="true">/</span>
          <RouterLink
            v-if="miga.to"
            :to="miga.to"
            class="text-muted-foreground transition-colors hover:text-foreground"
          >
            {{ miga.etiqueta }}
          </RouterLink>
          <span v-else class="font-medium text-foreground cifra-tabular">{{ miga.etiqueta }}</span>
        </template>
      </nav>
    </div>

    <div class="flex items-center gap-2">
      <button
        type="button"
        data-testid="boton-tema"
        class="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        :aria-label="esOscuro ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'"
        @click="alternarTema"
      >
        <Sun v-if="esOscuro" class="h-4 w-4" aria-hidden="true" />
        <Moon v-else class="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  </header>
</template>
