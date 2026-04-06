import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: [
      "src/**/*.test.ts",
      "src/**/__tests__/*.test.ts",
      "tests/unit/**/*.test.ts",
      "tests/api/**/*.test.ts",
      "tests/integration/**/*.test.ts",
      "tests/contract/**/*.test.ts",
    ],
    exclude: [
      "node_modules/**",
      "node_modules_old/**",
      "dist/**",
      "frontend/**",
    ],
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov", "html", "json-summary"],
      include: ["src/**/*.ts"],
      exclude: ["src/**/*.d.ts", "src/types/**", "src/**/__tests__/**"],
      thresholds: {
        // Global coverage thresholds — increase as test coverage grows
        lines: 30,
        functions: 30,
        branches: 25,
        statements: 30,
        // Critical paths: higher threshold for security-sensitive code
        "src/lib/encryption.ts": {
          lines: 80,
          functions: 80,
          branches: 70,
          statements: 80,
        },
      },
    },
    testTimeout: 30000,
    setupFiles: ["./tests/setup.ts"],
  },
  resolve: {
    alias: {
      // Handle .js extension imports in ESM
    },
  },
});
