import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { handleWebhookMiddleware } from "./server/github-webhook.js";

function githubWebhookPlugin() {
  const attach = (server) => {
    server.middlewares.use(async (req, res, next) => {
      try {
        const handled = await handleWebhookMiddleware(req, res);
        if (!handled) next();
      } catch (err) {
        next(err);
      }
    });
  };
  return {
    name: "github-webhook-middleware",
    configureServer: attach,
    configurePreviewServer: attach,
  };
}

export default defineConfig({
  plugins: [react(), githubWebhookPlugin()], // Fast Refresh in dev; the plugin was installed but never configured
  build: { chunkSizeWarningLimit: 1200 }, // three.js alone is ~700 kB
});
