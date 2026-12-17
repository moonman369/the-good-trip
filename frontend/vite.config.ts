import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "The Good Trip",
        short_name: "Good Trip",
        description: "Offline-first trip planner",
        theme_color: "#110e12",
        background_color: "#090909",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        navigateFallbackDenylist: [/^\/api\//],
        // Trip definitions only. Auth and per-trip state are never cached by the service worker.
        runtimeCaching: [
          {
            urlPattern: ({ url }) => /^\/api\/trips(\/[^/]+)?$/.test(url.pathname),
            handler: "NetworkFirst",
            options: { cacheName: "trips", networkTimeoutSeconds: 4 },
          },
        ],
      },
    }),
  ],
  server: { proxy: { "/api": "http://localhost:4000" } },
  test: { environment: "node" },
});
