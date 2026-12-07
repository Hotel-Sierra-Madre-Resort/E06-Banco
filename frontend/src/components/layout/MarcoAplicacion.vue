<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { RouterView, useRoute } from "vue-router";

import BarraLateral from "@/components/layout/BarraLateral.vue";
import BarraSuperior, { type Miga } from "@/components/layout/BarraSuperior.vue";

const route = useRoute();
const menuAbierto = ref(false);

const migasActuales = computed<Miga[]>(() => {
  if (route.name === "estado-cuenta" && typeof route.params.numero === "string") {
    return [{ etiqueta: "Cuentas", to: "/cuentas" }, { etiqueta: route.params.numero }];
  }
  return [{ etiqueta: String(route.meta.titulo ?? "Transacciones") }];
});

function cerrarMenu(): void {
  menuAbierto.value = false;
}

function manejarTecla(evento: KeyboardEvent): void {
  if (evento.key === "Escape" && menuAbierto.value) {
    cerrarMenu();
  }
}

watch(
  () => route.fullPath,
  () => {
    cerrarMenu();
  },
);

onMounted(() => {
  window.addEventListener("keydown", manejarTecla);
});

onUnmounted(() => {
  window.removeEventListener("keydown", manejarTecla);
});
</script>

<template>
  <div class="flex min-h-screen bg-background text-foreground">
    <div
      v-if="menuAbierto"
      data-testid="fondo-menu-movil"
      class="fixed inset-0 z-30 bg-black/40 lg:hidden"
      aria-hidden="true"
      @click="cerrarMenu"
    />

    <BarraLateral :abierta-movil="menuAbierto" @cerrar="cerrarMenu" />

    <div class="flex min-w-0 flex-1 flex-col">
      <BarraSuperior
        :migas="migasActuales"
        :menu-abierto="menuAbierto"
        @alternar-menu="menuAbierto = !menuAbierto"
      />

      <main class="flex-1 overflow-x-hidden px-4 py-6 lg:px-6">
        <div class="mx-auto w-full max-w-[1280px]">
          <RouterView />
        </div>
      </main>
    </div>
  </div>
</template>
