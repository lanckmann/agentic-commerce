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
        manualChunks: {
          // Vendor chunks for better caching
          "vendor-react": ["react", "react-dom", "react-router-dom"],
          "vendor-polaris": ["@shopify/polaris"],
          "vendor-utils": ["zustand"],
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
