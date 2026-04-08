import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { visualizer } from "rollup-plugin-visualizer";

// Build size budget: 500KB gzipped maximum
const BUNDLE_SIZE_LIMIT_KB = 500;

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    // Bundle analyzer (only in analyze mode)
    mode === "analyze" &&
      visualizer({
        filename: "dist/bundle-stats.html",
        open: true,
        gzipSize: true,
        brotliSize: true,
      }),
  ].filter(Boolean),
  build: {
    outDir: "dist",
    emptyOutDir: true,
    // Enable source maps for production debugging
    sourcemap: mode === "development",
    // Chunk splitting strategy
    rollupOptions: {
      output: {
        // Vite 8 / Rolldown requires manualChunks as a function
        manualChunks(id: string) {
          if (id.includes("node_modules/react-dom") || id.includes("node_modules/react/") || id.includes("node_modules/react-router")) {
            return "vendor-react";
          }
          if (id.includes("node_modules/@shopify/polaris")) {
            return "vendor-polaris";
          }
          if (id.includes("node_modules/zustand")) {
            return "vendor-utils";
          }
        },
      },
    },
    // Report compressed sizes
    reportCompressedSize: true,
    // Chunk size warning threshold (in KB)
    chunkSizeWarningLimit: BUNDLE_SIZE_LIMIT_KB,
  },
  server: {
    proxy: {
      "/api": "http://localhost:3000",
    },
  },
}));
