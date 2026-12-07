// Web-Oberfläche: Vite baut web/ nach dist/public, der Server liefert sie von dort aus.
// `pnpm dev:web` startet Vite mit Neuladen und leitet API und Bilder an `pnpm dev` (Port 8080) weiter.
import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const root = path.dirname(fileURLToPath(import.meta.url));
const backend = `http://localhost:${process.env.PORT ?? 8080}`;

export default defineConfig({
  root: path.join(root, "web"),
  plugins: [react(), tailwindcss()],
  // @shared: Schemas aus src/, die Server und Oberfläche gemeinsam nutzen (nur zod, nichts aus Node)
  resolve: { alias: { "@shared": path.join(root, "src"), "@": path.join(root, "web/src") } },
  // Relative Pfade, damit die Oberfläche auch unter einem Präfix läuft (Ingress von Home Assistant)
  base: "./",
  build: { outDir: path.join(root, "dist/public"), emptyOutDir: true },
  server: {
    proxy: Object.fromEntries(["/api", "/group", "/display", "/kindle", "/kindle.png"].map((p) => [p, backend])),
  },
});
