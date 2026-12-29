import { execFileSync } from "node:child_process";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

let commitHash = "dev";
try {
  commitHash = execFileSync("git", ["rev-parse", "--short", "HEAD"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim() || "dev";
} catch {
  // fallback in non-git environments
}

export default defineConfig({
  base: "./",
  server: { proxy: { "/api": "http://127.0.0.1:8787" } },
  // The optional melody worker is the only importer. Resolve it up front
  // so a first scan in development doesn't replace an in-flight worker.
  optimizeDeps: { include: ["onnxruntime-web"] },
  preview: { proxy: { "/api": "http://127.0.0.1:8787" } },
  define: {
    __COMMIT_HASH__: JSON.stringify(commitHash),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg"],
      manifest: {
        name: "Accordion Lead Sheet Companion",
        short_name: "AccordionTab",
        description: "Mobile-first accordion lead sheet converter and practice companion",
        theme_color: "#09090b",
        background_color: "#09090b",
        display: "standalone",
        orientation: "any",
        icons: [
          {
            src: "favicon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        globIgnores: [
          "**/opencv*",
          "**/onnx*",
          "**/ort*",
          "**/*.wasm",
          "**/tesseract*",
          "**/*.traineddata*",
        ],
        runtimeCaching: [
          {
            urlPattern: ({ sameOrigin, url }) =>
              sameOrigin && /\/assets\/ort-wasm-[^/]+\.wasm$/.test(url.pathname),
            handler: "CacheFirst",
            options: {
              cacheName: "ort-local-wasm-v2",
              expiration: {
                maxEntries: 2,
                maxAgeSeconds: 365 * 24 * 60 * 60,
              },
              cacheableResponse: {
                statuses: [200],
              },
            },
          },
        ],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
    }),
  ],
  build: {
    outDir: "dist",
    target: "esnext",
    sourcemap: false,
  },
});
