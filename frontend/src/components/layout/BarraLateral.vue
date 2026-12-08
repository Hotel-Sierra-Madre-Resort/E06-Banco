<script setup lang="ts">
import {
  ArrowLeftRight,
  Banknote,
  BookOpen,
  CreditCard,
  ExternalLink,
  FileCode2,
  Landmark,
  LayoutDashboard,
  ScrollText,
  X,
} from "lucide-vue-next";
import { RouterLink, useRoute } from "vue-router";

defineProps<{
  abiertaMovil: boolean;
}>();

const emit = defineEmits<{
  cerrar: [];
}>();

const route = useRoute();

const GRUPOS_NAVEGACION = [
  {
    titulo: "Monitoreo",
    elementos: [
      { to: "/panel", etiqueta: "Panel", icono: LayoutDashboard },
      { to: "/", etiqueta: "Transacciones", icono: ArrowLeftRight },
      { to: "/movimientos", etiqueta: "Movimientos", icono: ScrollText },
      { to: "/cuentas", etiqueta: "Cuentas", icono: CreditCard },
    ],
  },
  {
    titulo: "Operación",
    elementos: [{ to: "/ventanilla", etiqueta: "Ventanilla", icono: Banknote }],
  },
] as const;

function estaActivo(ruta: string): boolean {
  if (ruta === "/") return route.path === "/";
  return route.path === ruta || route.path.startsWith(`${ruta}/`);
}
</script>

<template>
  <aside
    :class="[
      'fixed inset-y-0 left-0 z-40 flex w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-transform duration-200 lg:static lg:translate-x-0',
      abiertaMovil ? 'translate-x-0' : '-translate-x-full',
    ]"
    aria-label="Navegación principal"
  >
    <div class="flex h-14 items-center justify-between border-b border-sidebar-border px-4">
      <RouterLink
        to="/"
        class="flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-sidebar-foreground"
        @click="emit('cerrar')"
      >
        <Landmark class="h-5 w-5 text-brand" aria-hidden="true" />
        <span>Resort · Banco</span>
      </RouterLink>

      <button
        type="button"
        class="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground lg:hidden"
        aria-label="Cerrar menú"
        @click="emit('cerrar')"
      >
        <X class="h-4 w-4" aria-hidden="true" />
      </button>
    </div>

    <nav class="flex-1 overflow-y-auto px-3 py-4" aria-label="Módulos">
      <div v-for="(grupo, indice) in GRUPOS_NAVEGACION" :key="grupo.titulo" :class="indice > 0 ? 'mt-5' : ''">
        <p
          class="mb-2 px-2.5 text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase"
        >
          {{ grupo.titulo }}
        </p>
        <ul class="space-y-1">
          <li v-for="item in grupo.elementos" :key="item.to">
            <RouterLink v-slot="{ href, navigate }" :to="item.to" custom>
              <a
                :href="href"
                :aria-current="estaActivo(item.to) ? 'page' : undefined"
                :class="[
                  'relative flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors',
                  estaActivo(item.to)
                    ? 'bg-sidebar-accent font-medium text-sidebar-foreground'
                    : 'text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-foreground',
                ]"
                @click="
                  (evento) => {
                    void navigate(evento);
                    emit('cerrar');
                  }
                "
              >
                <span
                  v-if="estaActivo(item.to)"
                  class="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-module"
                  aria-hidden="true"
                />
                <component :is="item.icono" class="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{{ item.etiqueta }}</span>
              </a>
            </RouterLink>
          </li>
        </ul>
      </div>
    </nav>

    <div class="border-t border-sidebar-border p-3">
      <p
        class="mb-1.5 px-2.5 text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase"
      >
        Documentación
      </p>
      <ul class="space-y-1">
        <li>
          <a
            href="/guia/"
            target="_blank"
            rel="noopener noreferrer"
            class="flex h-8 items-center justify-between rounded-md px-2.5 text-[13px] text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground"
          >
            <span class="flex items-center gap-2">
              <BookOpen class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Guía de integración</span>
            </span>
            <ExternalLink class="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
          </a>
        </li>
        <li>
          <a
            href="/docs"
            target="_blank"
            rel="noopener noreferrer"
            class="flex h-8 items-center justify-between rounded-md px-2.5 text-[13px] text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground"
          >
            <span class="flex items-center gap-2">
              <FileCode2 class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>API / OpenAPI</span>
            </span>
            <ExternalLink class="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
          </a>
        </li>
      </ul>
    </div>
  </aside>
</template>
