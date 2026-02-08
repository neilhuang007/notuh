import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "path";

export default defineConfig({
  plugins: [svelte(), tailwindcss()],
  resolve: {
    alias: {
      $lib: resolve("./src/lib"),
    },
  },
  clearScreen: false,
  server: {
    port: 3000,
    strictPort: false,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
});
