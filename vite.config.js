import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()], // Fast Refresh in dev; the plugin was installed but never configured
  build: { chunkSizeWarningLimit: 1200 }, // three.js alone is ~700 kB
});
