import { copyFileSync } from "node:fs";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// In development the token service runs on :8020 (uv run uvicorn live_agent.server:app --port 8020); production serves this build.
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Vercel answers an unknown address with 404.html: the same app, which then says that the page doesn't exist.
    { name: "404", apply: "build", closeBundle: () => copyFileSync("dist/index.html", "dist/404.html") },
  ],
  server: { proxy: { "/api": "http://localhost:8020" } },
});
