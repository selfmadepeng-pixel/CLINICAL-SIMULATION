import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cozeApiPlugin } from "./src/server/vite-plugin";

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react(), cozeApiPlugin()],
  resolve: {
    alias: { "@": path.resolve(root, "src") },
  },
  server: { host: "0.0.0.0", port: 5000, allowedHosts: true },
  preview: { host: "0.0.0.0", port: 5000, allowedHosts: true },
});
