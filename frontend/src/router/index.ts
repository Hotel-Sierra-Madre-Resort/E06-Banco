import { createRouter, createWebHistory } from "vue-router";

import BitacoraVista from "@/pages/BitacoraVista.vue";

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: "/",
      name: "transacciones",
      component: BitacoraVista,
      meta: {
        titulo: "Transacciones",
      },
    },
    {
      path: "/:pathMatch(.*)*",
      redirect: "/",
    },
  ],
});

export default router;
