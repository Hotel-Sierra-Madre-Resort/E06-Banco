<script setup lang="ts">
import { computed } from "vue";

import { formatearImporte } from "@/lib/formato";
import type { PuntoSaldo } from "@/lib/series";

const props = defineProps<{
  puntos: readonly PuntoSaldo[];
}>();

const ANCHO = 720;
const ALTO = 180;
const PAD_IZQ = 76;
const PAD_DER = 18;
const PAD_SUP = 16;
const PAD_INF = 24;
const ALTO_UTIL = ALTO - PAD_SUP - PAD_INF;

const limitesY = computed(() => {
  if (props.puntos.length === 0) return { min: 0, max: 100 };
  const saldos = props.puntos.map((p) => p.saldo);
  const brutoMin = Math.min(...saldos);
  const brutoMax = Math.max(...saldos);
  if (brutoMin === brutoMax) {
    const holgura = Math.max(100, Math.abs(brutoMin) * 0.05);
    return { min: Math.max(0, brutoMin - holgura), max: brutoMax + holgura };
  }
  const margen = (brutoMax - brutoMin) * 0.08;
  return { min: Math.max(0, brutoMin - margen), max: brutoMax + margen };
});

function posY(valor: number): number {
  const { min, max } = limitesY.value;
  const rango = Math.max(1, max - min);
  return PAD_SUP + (1 - (valor - min) / rango) * ALTO_UTIL;
}

const marcasY = computed(() => {
  const { min, max } = limitesY.value;
  return [min, (min + max) / 2, max].map((valor) => ({
    valor,
    y: posY(valor),
    etiqueta: formatearImporte(valor).replace(".00", ""),
  }));
});

const coordenadas = computed(() => {
  const n = props.puntos.length;
  const anchoUtil = ANCHO - PAD_IZQ - PAD_DER;
  return props.puntos.map((punto, indice) => {
    const x = n <= 1 ? PAD_IZQ + anchoUtil / 2 : PAD_IZQ + (indice * anchoUtil) / (n - 1);
    return {
      ...punto,
      x,
      y: posY(punto.saldo),
    };
  });
});

const puntosPolilinea = computed(() => coordenadas.value.map((p) => `${p.x},${p.y}`).join(" "));

const rutaArea = computed(() => {
  const pts = coordenadas.value;
  if (pts.length < 2) return "";
  const base = ALTO - PAD_INF;
  const trazo = pts.map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x},${p.y}`).join(" ");
  return `${trazo} L${pts[pts.length - 1].x},${base} L${pts[0].x},${base} Z`;
});
</script>

<template>
  <div>
    <div
      v-if="puntos.length === 0"
      class="flex h-[180px] items-center justify-center rounded-md border border-dashed border-border text-sm text-muted-foreground"
    >
      Sin puntos para graficar en este periodo.
    </div>

    <template v-else>
      <svg
        data-testid="grafica-evolucion-saldo"
        :viewBox="`0 0 ${ANCHO} ${ALTO}`"
        class="h-[180px] w-full overflow-visible"
        role="img"
        aria-label="Evolución del saldo de la cuenta"
      >
        <g v-for="(marca, idx) in marcasY" :key="idx">
          <line
            :x1="PAD_IZQ"
            :x2="ANCHO - PAD_DER"
            :y1="marca.y"
            :y2="marca.y"
            stroke="var(--border)"
            stroke-dasharray="2 4"
          />
          <text
            :x="PAD_IZQ - 8"
            :y="marca.y + 4"
            font-size="10"
            text-anchor="end"
            fill="var(--muted-foreground)"
          >
            {{ marca.etiqueta }}
          </text>
        </g>

        <path v-if="rutaArea" :d="rutaArea" fill="var(--module)" opacity="0.08" />
        <polyline
          v-if="coordenadas.length >= 2"
          fill="none"
          stroke="var(--module)"
          stroke-width="2"
          :points="puntosPolilinea"
        />

        <circle
          v-for="(punto, idx) in coordenadas"
          :key="`${punto.etiqueta}-${idx}`"
          :cx="punto.x"
          :cy="punto.y"
          r="3.5"
          fill="var(--card)"
          stroke="var(--module)"
          stroke-width="2"
        >
          <title>{{ punto.etiqueta }}: {{ formatearImporte(punto.saldo) }}</title>
        </circle>
      </svg>

      <table data-testid="tabla-saldo-accesible" class="sr-only">
        <caption>Evolución del saldo</caption>
        <thead>
          <tr>
            <th>Referencia</th>
            <th>Saldo</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(punto, idx) in puntos" :key="`${punto.etiqueta}-${idx}`">
            <td>{{ punto.etiqueta }}</td>
            <td>{{ formatearImporte(punto.saldo) }}</td>
          </tr>
        </tbody>
      </table>
    </template>
  </div>
</template>
