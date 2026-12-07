import { createRouter, createWebHistory } from "vue-router";

import BitacoraVista from "@/pages/BitacoraVista.vue";
import CuentasVista from "@/pages/CuentasVista.vue";
import EstadoCuentaVista from "@/pages/EstadoCuentaVista.vue";
import MovimientosVista from "@/pages/MovimientosVista.vue";
import PanelVista from "@/pages/PanelVista.vue";
import VentanillaVista from "@/pages/VentanillaVista.vue";

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: "/panel",
      name: "panel",
      component: PanelVista,
      meta: {
        titulo: "Panel",
      },
    },
    {
      path: "/",
      name: "transacciones",
      component: BitacoraVista,
      meta: {
        titulo: "Transacciones",
      },
    },
    {
      path: "/movimientos",
      name: "movimientos",
      component: MovimientosVista,
      meta: {
        titulo: "Movimientos",
      },
    },
    {
      path: "/cuentas",
      name: "cuentas",
      component: CuentasVista,
      meta: {
        titulo: "Cuentas",
      },
    },
    {
      path: "/cuentas/:numero",
      name: "estado-cuenta",
      component: EstadoCuentaVista,
      meta: {
        titulo: "Estado de cuenta",
        seccion: "Cuentas",
      },
    },
    {
      path: "/ventanilla",
      name: "ventanilla",
      component: VentanillaVista,
      meta: {
        titulo: "Ventanilla",
      },
    },
    {
      path: "/:pathMatch(.*)*",
      redirect: "/",
    },
  ],
});

export default router;
