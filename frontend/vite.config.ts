import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The backend the dev server proxies to; set API_URL to use another port.
const api = process.env.API_URL ?? "http://localhost:8000";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { "/api": api, "/media": api },
  },
});
