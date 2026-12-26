import tailwind from "@tailwindcss/vite";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
const proxy = { "/api": "http://127.0.0.1:8192" };
export default defineConfig({
  optimizeDeps: { exclude: ["maplibre-gl"] },
  build: { copyPublicDir: false },
  plugins: [
    tailwind(),
    {
      name: "local-boundaries",
      apply: "build",
      generateBundle() {
        for (const fileName of ["soi.json", "dist.json"])
          this.emitFile({
            type: "asset",
            fileName,
            source: readFileSync("public/" + fileName),
          });
      },
    },
  ],
  server: {
    port: 5191,
    proxy,
    fs: {
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem}",
        "**/.git/**",
        "**/var/**",
        "**/.venv/**",
      ],
    },
  },
  preview: { proxy },
});
