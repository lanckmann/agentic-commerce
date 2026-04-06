/**
 * Environment Validator Tests
 *
 * Tests that production secrets are properly validated at startup.
 * The application MUST refuse to start in production without required secrets.
 *
 * NOTE: envValidator.ts has `export const env = getEnv()` at module level,
 * which means validation runs during import. Production tests that expect
 * throws must catch the import error rather than calling validateEnv() after import.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// Store original env
const originalEnv = { ...process.env };

// Mock logger to avoid noise in tests
vi.mock("../../utils/logger.js", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

describe("envValidator", () => {
  beforeEach(() => {
    // Reset modules to clear cached env
    vi.resetModules();
    // Reset env
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe("validateEnv() in production mode", () => {
    it("should throw if PII_ENCRYPTION_KEY and ENCRYPTION_SECRET are both missing", async () => {
      process.env.NODE_ENV = "production";
      process.env.SHOPIFY_STORE_DOMAIN = "test.myshopify.com";
      process.env.SHOPIFY_ACCESS_TOKEN = "shpat_test";
      process.env.SHOPIFY_STOREFRONT_TOKEN = "test_storefront";
      process.env.SHOPIFY_API_KEY = "test_api_key";
      process.env.SHOPIFY_API_SECRET = "test_api_secret";
      process.env.AUDIT_HMAC_SECRET = "test_hmac_secret";
      // Deliberately omit PII_ENCRYPTION_KEY and ENCRYPTION_SECRET
      delete process.env.PII_ENCRYPTION_KEY;
      delete process.env.ENCRYPTION_SECRET;

      // Module-level `export const env = getEnv()` triggers validation on import
      // So the import itself should throw
      await expect(import("../envValidator.js")).rejects.toThrow(/PII_ENCRYPTION_KEY/);
    });

    it("should throw if AUDIT_HMAC_SECRET and MCP_API_KEY are both missing", async () => {
      process.env.NODE_ENV = "production";
      process.env.SHOPIFY_STORE_DOMAIN = "test.myshopify.com";
      process.env.SHOPIFY_ACCESS_TOKEN = "shpat_test";
      process.env.SHOPIFY_STOREFRONT_TOKEN = "test_storefront";
      process.env.SHOPIFY_API_KEY = "test_api_key";
      process.env.SHOPIFY_API_SECRET = "test_api_secret";
      process.env.PII_ENCRYPTION_KEY = "test_encryption_key";
      // Deliberately omit AUDIT_HMAC_SECRET and MCP_API_KEY
      delete process.env.AUDIT_HMAC_SECRET;
      delete process.env.MCP_API_KEY;

      await expect(import("../envValidator.js")).rejects.toThrow(/AUDIT_HMAC_SECRET/);
    });

    it("should throw if SHOPIFY_API_SECRET is missing", async () => {
      process.env.NODE_ENV = "production";
      process.env.SHOPIFY_STORE_DOMAIN = "test.myshopify.com";
      process.env.SHOPIFY_ACCESS_TOKEN = "shpat_test";
      process.env.SHOPIFY_STOREFRONT_TOKEN = "test_storefront";
      process.env.SHOPIFY_API_KEY = "test_api_key";
      process.env.PII_ENCRYPTION_KEY = "test_encryption_key";
      process.env.AUDIT_HMAC_SECRET = "test_hmac_secret";
      // Deliberately omit SHOPIFY_API_SECRET
      delete process.env.SHOPIFY_API_SECRET;

      await expect(import("../envValidator.js")).rejects.toThrow(/SHOPIFY_API_SECRET/);
    });

    it("should pass validation when all production secrets are set", async () => {
      process.env.NODE_ENV = "production";
      process.env.SHOPIFY_STORE_DOMAIN = "test.myshopify.com";
      process.env.SHOPIFY_ACCESS_TOKEN = "shpat_test";
      process.env.SHOPIFY_STOREFRONT_TOKEN = "test_storefront";
      process.env.SHOPIFY_API_KEY = "test_api_key";
      process.env.SHOPIFY_API_SECRET = "test_api_secret";
      process.env.PII_ENCRYPTION_KEY = "test_encryption_key_32_chars_ok!";
      process.env.AUDIT_HMAC_SECRET = "test_hmac_secret";
      process.env.SESSION_SECRET = "test_session_secret";
      process.env.DATABASE_URL = "postgresql://localhost:5432/test";
      process.env.REDIS_URL = "redis://localhost:6379";

      const { validateEnv } = await import("../envValidator.js");

      expect(() => validateEnv()).not.toThrow();
    });

    it("should accept ENCRYPTION_SECRET as fallback for PII_ENCRYPTION_KEY", async () => {
      process.env.NODE_ENV = "production";
      process.env.SHOPIFY_STORE_DOMAIN = "test.myshopify.com";
      process.env.SHOPIFY_ACCESS_TOKEN = "shpat_test";
      process.env.SHOPIFY_STOREFRONT_TOKEN = "test_storefront";
      process.env.SHOPIFY_API_KEY = "test_api_key";
      process.env.SHOPIFY_API_SECRET = "test_api_secret";
      process.env.ENCRYPTION_SECRET = "fallback_encryption_secret"; // Using fallback
      process.env.AUDIT_HMAC_SECRET = "test_hmac_secret";
      process.env.SESSION_SECRET = "test_session_secret";
      process.env.DATABASE_URL = "postgresql://localhost:5432/test";
      process.env.REDIS_URL = "redis://localhost:6379";

      const { validateEnv } = await import("../envValidator.js");

      expect(() => validateEnv()).not.toThrow();
    });

    it("should accept MCP_API_KEY as fallback for AUDIT_HMAC_SECRET", async () => {
      process.env.NODE_ENV = "production";
      process.env.SHOPIFY_STORE_DOMAIN = "test.myshopify.com";
      process.env.SHOPIFY_ACCESS_TOKEN = "shpat_test";
      process.env.SHOPIFY_STOREFRONT_TOKEN = "test_storefront";
      process.env.SHOPIFY_API_KEY = "test_api_key";
      process.env.SHOPIFY_API_SECRET = "test_api_secret";
      process.env.PII_ENCRYPTION_KEY = "test_encryption_key";
      process.env.MCP_API_KEY = "mcp_api_key_fallback"; // Using fallback
      process.env.SESSION_SECRET = "test_session_secret";
      process.env.DATABASE_URL = "postgresql://localhost:5432/test";
      process.env.REDIS_URL = "redis://localhost:6379";

      const { validateEnv } = await import("../envValidator.js");

      expect(() => validateEnv()).not.toThrow();
    });
  });

  describe("validateEnv() in development mode", () => {
    it("should warn but not throw when secrets are missing in development", async () => {
      process.env.NODE_ENV = "development";
      process.env.SHOPIFY_STORE_DOMAIN = "test.myshopify.com";
      process.env.SHOPIFY_ACCESS_TOKEN = "shpat_test";
      process.env.SHOPIFY_STOREFRONT_TOKEN = "test_storefront";
      process.env.SHOPIFY_API_KEY = "test_api_key";
      process.env.SHOPIFY_API_SECRET = "test_api_secret";
      // Deliberately omit security secrets
      delete process.env.PII_ENCRYPTION_KEY;
      delete process.env.ENCRYPTION_SECRET;
      delete process.env.AUDIT_HMAC_SECRET;
      delete process.env.MCP_API_KEY;

      // In development mode, import should succeed (warn, not throw)
      const _mod = await import("../envValidator.js");
      const { logger } = await import("../../utils/logger.js");

      // validateEnv was already called during import via `export const env = getEnv()`
      // The logger.warn should have been called during that import
      expect(logger.warn).toHaveBeenCalled();
    });
  });

  describe("getRequiredSecret()", () => {
    it("should return primary value when set", async () => {
      process.env.NODE_ENV = "development";
      process.env.SHOPIFY_STORE_DOMAIN = "test.myshopify.com";
      process.env.SHOPIFY_ACCESS_TOKEN = "shpat_test";
      process.env.SHOPIFY_STOREFRONT_TOKEN = "test_storefront";
      process.env.SHOPIFY_API_KEY = "test_api_key";
      process.env.SHOPIFY_API_SECRET = "test_api_secret";
      process.env.TEST_PRIMARY = "primary_value";
      process.env.TEST_FALLBACK = "fallback_value";

      const { getRequiredSecret } = await import("../envValidator.js");

      expect(getRequiredSecret("TEST_PRIMARY", "TEST_FALLBACK")).toBe("primary_value");
    });

    it("should return fallback value when primary is not set", async () => {
      process.env.NODE_ENV = "development";
      process.env.SHOPIFY_STORE_DOMAIN = "test.myshopify.com";
      process.env.SHOPIFY_ACCESS_TOKEN = "shpat_test";
      process.env.SHOPIFY_STOREFRONT_TOKEN = "test_storefront";
      process.env.SHOPIFY_API_KEY = "test_api_key";
      process.env.SHOPIFY_API_SECRET = "test_api_secret";
      delete process.env.TEST_PRIMARY;
      process.env.TEST_FALLBACK = "fallback_value";

      const { getRequiredSecret } = await import("../envValidator.js");

      expect(getRequiredSecret("TEST_PRIMARY", "TEST_FALLBACK")).toBe("fallback_value");
    });

    it("should throw in production when neither primary nor fallback is set", async () => {
      process.env.NODE_ENV = "production";
      process.env.SHOPIFY_STORE_DOMAIN = "test.myshopify.com";
      process.env.SHOPIFY_ACCESS_TOKEN = "shpat_test";
      process.env.SHOPIFY_STOREFRONT_TOKEN = "test_storefront";
      process.env.SHOPIFY_API_KEY = "test_api_key";
      process.env.SHOPIFY_API_SECRET = "test_api_secret";
      process.env.PII_ENCRYPTION_KEY = "test_encryption_key";
      process.env.AUDIT_HMAC_SECRET = "test_hmac_secret";
      process.env.SESSION_SECRET = "test_session_secret";
      process.env.DATABASE_URL = "postgresql://localhost:5432/test";
      process.env.REDIS_URL = "redis://localhost:6379";
      delete process.env.TEST_PRIMARY;
      delete process.env.TEST_FALLBACK;

      const { getRequiredSecret } = await import("../envValidator.js");

      expect(() => getRequiredSecret("TEST_PRIMARY", "TEST_FALLBACK")).toThrow(
        /Required secret TEST_PRIMARY is not set/
      );
    });

    it("should return devFallback in development when nothing is set", async () => {
      process.env.NODE_ENV = "development";
      process.env.SHOPIFY_STORE_DOMAIN = "test.myshopify.com";
      process.env.SHOPIFY_ACCESS_TOKEN = "shpat_test";
      process.env.SHOPIFY_STOREFRONT_TOKEN = "test_storefront";
      process.env.SHOPIFY_API_KEY = "test_api_key";
      process.env.SHOPIFY_API_SECRET = "test_api_secret";
      delete process.env.TEST_PRIMARY;
      delete process.env.TEST_FALLBACK;

      const { getRequiredSecret } = await import("../envValidator.js");

      expect(
        getRequiredSecret("TEST_PRIMARY", "TEST_FALLBACK", "dev_default")
      ).toBe("dev_default");
    });
  });

  describe("isProduction() and isDevelopment()", () => {
    it("isProduction() returns true only in production", async () => {
      process.env.NODE_ENV = "production";
      process.env.SHOPIFY_STORE_DOMAIN = "test.myshopify.com";
      process.env.SHOPIFY_ACCESS_TOKEN = "shpat_test";
      process.env.SHOPIFY_STOREFRONT_TOKEN = "test_storefront";
      process.env.SHOPIFY_API_KEY = "test_api_key";
      process.env.SHOPIFY_API_SECRET = "test_api_secret";
      process.env.PII_ENCRYPTION_KEY = "test_encryption_key";
      process.env.AUDIT_HMAC_SECRET = "test_hmac_secret";
      process.env.SESSION_SECRET = "test_session_secret";
      process.env.DATABASE_URL = "postgresql://localhost:5432/test";
      process.env.REDIS_URL = "redis://localhost:6379";

      const { isProduction } = await import("../envValidator.js");
      expect(isProduction()).toBe(true);
    });

    it("isProduction() returns false in development", async () => {
      process.env.NODE_ENV = "development";
      process.env.SHOPIFY_STORE_DOMAIN = "test.myshopify.com";
      process.env.SHOPIFY_ACCESS_TOKEN = "shpat_test";
      process.env.SHOPIFY_STOREFRONT_TOKEN = "test_storefront";
      process.env.SHOPIFY_API_KEY = "test_api_key";
      process.env.SHOPIFY_API_SECRET = "test_api_secret";

      const { isProduction } = await import("../envValidator.js");
      expect(isProduction()).toBe(false);
    });

    it("isDevelopment() returns true in development", async () => {
      process.env.NODE_ENV = "development";
      process.env.SHOPIFY_STORE_DOMAIN = "test.myshopify.com";
      process.env.SHOPIFY_ACCESS_TOKEN = "shpat_test";
      process.env.SHOPIFY_STOREFRONT_TOKEN = "test_storefront";
      process.env.SHOPIFY_API_KEY = "test_api_key";
      process.env.SHOPIFY_API_SECRET = "test_api_secret";

      const { isDevelopment } = await import("../envValidator.js");
      expect(isDevelopment()).toBe(true);
    });

    it("isDevelopment() returns true in test", async () => {
      process.env.NODE_ENV = "test";
      process.env.SHOPIFY_STORE_DOMAIN = "test.myshopify.com";
      process.env.SHOPIFY_ACCESS_TOKEN = "shpat_test";
      process.env.SHOPIFY_STOREFRONT_TOKEN = "test_storefront";
      process.env.SHOPIFY_API_KEY = "test_api_key";
      process.env.SHOPIFY_API_SECRET = "test_api_secret";

      const { isDevelopment } = await import("../envValidator.js");
      expect(isDevelopment()).toBe(true);
    });

    it("isDevelopment() returns true when NODE_ENV is not set", async () => {
      delete process.env.NODE_ENV;
      process.env.SHOPIFY_STORE_DOMAIN = "test.myshopify.com";
      process.env.SHOPIFY_ACCESS_TOKEN = "shpat_test";
      process.env.SHOPIFY_STOREFRONT_TOKEN = "test_storefront";
      process.env.SHOPIFY_API_KEY = "test_api_key";
      process.env.SHOPIFY_API_SECRET = "test_api_secret";

      const { isDevelopment } = await import("../envValidator.js");
      expect(isDevelopment()).toBe(true);
    });
  });
});
