import { fileURLToPath, URL } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vitest/config";

const puertoLocal = process.env.PUERTO_LOCAL ?? "8080";
const destinoApi = `http://localhost:${puertoLocal}`;

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    proxy: {
      "/api": {
        target: destinoApi,
        changeOrigin: true,
      },
      "/docs": {
        target: destinoApi,
        changeOrigin: true,
      },
      "/redoc": {
        target: destinoApi,
        changeOrigin: true,
      },
      "/openapi.json": {
        target: destinoApi,
        changeOrigin: true,
      },
      "/guia": {
        target: destinoApi,
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./tests/setup.ts"],
  },
});
