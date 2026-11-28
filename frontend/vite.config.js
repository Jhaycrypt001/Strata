import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The API runs on :4000. Proxying /v1 keeps the browser on one origin, so the
// session cookie is first-party and SSE streams need no CORS.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/v1": { target: "http://localhost:4000", changeOrigin: false },
    },
  },
});
