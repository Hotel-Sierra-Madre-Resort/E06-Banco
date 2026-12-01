<script setup lang="ts">
import { Lock } from "lucide-vue-next";

import FiltrosBitacora from "@/components/bitacora/FiltrosBitacora.vue";
import TablaTransacciones from "@/components/bitacora/TablaTransacciones.vue";
import { LIMITE_POR_PAGINA, usarTransacciones } from "@/composables/usarTransacciones";

const {
  filtros,
  desplazamiento,
  transacciones,
  total,
  cargando,
  error,
  hayFiltrosActivos,
  paginaActual,
  totalPaginas,
  hayPaginaAnterior,
  hayPaginaSiguiente,
  recargar,
  limpiarFiltros,
  irPaginaAnterior,
  irPaginaSiguiente,
} = usarTransacciones();

function manejarSeleccion(): void {
  // El modal de detalle se conecta en el paso siguiente.
}
</script>

<template>
  <section class="space-y-5">
    <header class="space-y-1.5">
      <div
        class="inline-flex items-center gap-1.5 rounded-sm border border-border bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground"
      >
        <Lock class="h-3 w-3" aria-hidden="true" />
        <span>Solo lectura</span>
      </div>
      <h1 class="text-2xl leading-8 font-semibold tracking-[-0.02em] text-foreground">
        Transacciones
      </h1>
      <p class="text-sm text-muted-foreground">
        Todas las operaciones recibidas, aprobadas o rechazadas, con su comprobante y sus
        movimientos.
      </p>
    </header>

    <FiltrosBitacora
      :filtros="filtros"
      :total="total"
      :cargando="cargando"
      :hay-filtros-activos="hayFiltrosActivos"
      @actualizar:q="filtros.q = $event"
      @actualizar:estatus="filtros.estatus = $event"
      @actualizar:tipo-operacion="filtros.tipo_operacion = $event"
      @actualizar:sistema-solicitante="filtros.sistema_solicitante = $event"
      @limpiar="limpiarFiltros"
    />

    <TablaTransacciones
      :transacciones="transacciones"
      :total="total"
      :limite="LIMITE_POR_PAGINA"
      :desplazamiento="desplazamiento"
      :cargando="cargando"
      :error="error"
      :hay-filtros-activos="hayFiltrosActivos"
      :pagina-actual="paginaActual"
      :total-paginas="totalPaginas"
      :hay-pagina-anterior="hayPaginaAnterior"
      :hay-pagina-siguiente="hayPaginaSiguiente"
      @seleccionar="manejarSeleccion"
      @reintentar="recargar"
      @limpiar-filtros="limpiarFiltros"
      @pagina-anterior="irPaginaAnterior"
      @pagina-siguiente="irPaginaSiguiente"
    />
  </section>
</template>
