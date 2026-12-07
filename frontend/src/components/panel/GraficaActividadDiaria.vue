<script setup lang="ts">
import { computed } from "vue";

import type { ActividadDiaria } from "@/api/resumen";

const props = defineProps<{
  dias: readonly ActividadDiaria[];
}>();

const ANCHO = 720;
const ALTO = 220;
const PAD_IZQ = 36;
const PAD_DER = 16;
const PAD_SUP = 16;
const PAD_INF = 26;
const ALTO_UTIL = ALTO - PAD_SUP - PAD_INF;

const maximoTotal = computed(() => {
  const mayor = props.dias.reduce((acc, d) => Math.max(acc, d.aprobadas + d.rechazadas), 0);
  return Math.max(4, Math.ceil(mayor / 5) * 5);
});

const marcasY = computed(() => {
  const max = maximoTotal.value;
  return [0, Math.round(max / 2), max].map((valor) => ({
    valor,
    y: ALTO - PAD_INF - (valor / max) * ALTO_UTIL,
  }));
});

const barras = computed(() => {
  const n = props.dias.length;
  if (n === 0) return [];
  const anchoDisponible = ANCHO - PAD_IZQ - PAD_DER;
  const paso = anchoDisponible / n;
  const anchoBarra = Math.max(4, Math.min(34, paso * 0.56));
  const pasoEtiqueta = n <= 12 ? 1 : Math.ceil(n / 10);

  return props.dias.map((dia, indice) => {
    const x = PAD_IZQ + indice * paso + (paso - anchoBarra) / 2;
    const altoAprobadas = (dia.aprobadas / maximoTotal.value) * ALTO_UTIL;
    const altoRechazadas = (dia.rechazadas / maximoTotal.value) * ALTO_UTIL;
    const yBase = ALTO - PAD_INF;
    const etiquetaCorta = `${dia.fecha.slice(8, 10)}/${dia.fecha.slice(5, 7)}`;

    return {
      fecha: dia.fecha,
      etiquetaCorta,
      mostrarEtiqueta: indice % pasoEtiqueta === 0 || indice === n - 1,
      x,
      xCentro: x + anchoBarra / 2,
      ancho: anchoBarra,
      yAprobadas: yBase - altoAprobadas,
      altoAprobadas,
      yRechazadas: yBase - altoAprobadas - altoRechazadas,
      altoRechazadas,
      aprobadas: dia.aprobadas,
      rechazadas: dia.rechazadas,
    };
  });
});
</script>

<template>
  <div>
    <div
      v-if="dias.length === 0"
      class="flex h-[220px] items-center justify-center rounded-md border border-dashed border-border text-sm text-muted-foreground"
    >
      Sin actividad diaria registrada en este periodo.
    </div>

    <template v-else>
      <svg
        data-testid="grafica-actividad-diaria"
        :viewBox="`0 0 ${ANCHO} ${ALTO}`"
        class="h-[220px] w-full overflow-visible"
        role="img"
        aria-label="Actividad diaria de transacciones aprobadas y rechazadas"
      >
        <line
          :x1="PAD_IZQ"
          :y1="ALTO - PAD_INF"
          :x2="ANCHO - PAD_DER"
          :y2="ALTO - PAD_INF"
          stroke="var(--border)"
        />
        <g v-for="marca in marcasY" :key="marca.valor">
          <text
            :x="PAD_IZQ - 6"
            :y="marca.y + 4"
            font-size="10"
            text-anchor="end"
            fill="var(--muted-foreground)"
          >
            {{ marca.valor }}
          </text>
          <line
            v-if="marca.valor > 0"
            :x1="PAD_IZQ"
            :x2="ANCHO - PAD_DER"
            :y1="marca.y"
            :y2="marca.y"
            stroke="var(--border)"
            stroke-dasharray="2 4"
          />
        </g>

        <g v-for="barra in barras" :key="barra.fecha">
          <rect
            v-if="barra.altoAprobadas > 0"
            :x="barra.x"
            :y="barra.yAprobadas"
            :width="barra.ancho"
            :height="barra.altoAprobadas"
            rx="2"
            fill="var(--success)"
          >
            <title>{{ barra.fecha }}: {{ barra.aprobadas }} aprobadas</title>
          </rect>
          <rect
            v-if="barra.altoRechazadas > 0"
            :x="barra.x"
            :y="barra.yRechazadas"
            :width="barra.ancho"
            :height="barra.altoRechazadas"
            rx="2"
            fill="var(--destructive)"
            opacity="0.85"
          >
            <title>{{ barra.fecha }}: {{ barra.rechazadas }} rechazadas</title>
          </rect>
          <text
            v-if="barra.mostrarEtiqueta"
            :x="barra.xCentro"
            :y="ALTO - 8"
            font-size="10"
            text-anchor="middle"
            fill="var(--muted-foreground)"
          >
            {{ barra.etiquetaCorta }}
          </text>
        </g>
      </svg>

      <table data-testid="tabla-actividad-accesible" class="sr-only">
        <caption>Actividad diaria de transacciones</caption>
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Aprobadas</th>
            <th>Rechazadas</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="dia in dias" :key="dia.fecha">
            <td>{{ dia.fecha }}</td>
            <td>{{ dia.aprobadas }}</td>
            <td>{{ dia.rechazadas }}</td>
          </tr>
        </tbody>
      </table>
    </template>
  </div>
</template>
