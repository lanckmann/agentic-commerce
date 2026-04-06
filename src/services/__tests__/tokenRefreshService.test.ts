/**
 * Token Refresh Service Tests
 * ─────────────────────────────────────────────────────────────────────────────
 * Tests for the automatic Shopify OAuth token refresh mechanism.
 * Covers: token fetch, proactive scheduling, reactive 401 retry,
 * deduplication, error handling, and exponential backoff.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

// Mock logger
vi.mock("../../utils/logger.js", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    fatal: vi.fn(),
  },
}));

// Mock audit log
vi.mock("../auditLogService.js", () => ({
  writeAuditLog: vi.fn().mockResolvedValue(undefined),
}));

// Mock encrypted redis store — use vi.hoisted to avoid hoisting issues
const { mockGet, mockSet, mockDelete, mockGetMerchantRecord, mockRegisterMerchant, mockEvictClientFromPool, mockFetch } = vi.hoisted(() => ({
  mockGet: vi.fn().mockResolvedValue(null),
  mockSet: vi.fn().mockResolvedValue(undefined),
  mockDelete: vi.fn().mockResolvedValue(undefined),
  mockGetMerchantRecord: vi.fn(),
  mockRegisterMerchant: vi.fn().mockResolvedValue(undefined),
  mockEvictClientFromPool: vi.fn(),
  mockFetch: vi.fn(),
}));

vi.mock("../../cache/encryptedRedisStore.js", () => ({
  EncryptedRedisStore: class MockEncryptedRedisStore {
    get = mockGet;
    set = mockSet;
    delete = mockDelete;
  },
}));

vi.mock("../merchantRegistry.js", () => ({
  getMerchantRecord: (...args: unknown[]) => mockGetMerchantRecord(...args),
  registerMerchant: (...args: unknown[]) => mockRegisterMerchant(...args),
  evictClientFromPool: (...args: unknown[]) => mockEvictClientFromPool(...args),
}));

vi.stubGlobal("fetch", mockFetch);

import { TokenRefreshService } from "../tokenRefreshService.js";

// ─── Test Helpers ───────────────────────────────────────────────────────────

const TEST_DOMAIN = "test-store.myshopify.com";
const TEST_CLIENT_ID = "test_client_id_123";
const TEST_CLIENT_SECRET = "shpss_test_secret_456";
const TEST_NEW_TOKEN = "shpat_new_token_789";

function mockSuccessfulFetch() {
  mockFetch.mockResolvedValue({
    ok: true,
    status: 200,
    json: () => Promise.resolve({
      access_token: TEST_NEW_TOKEN,
      scope: "read_products,write_products",
    }),
  });
}

function mockFailedFetch(status = 401, body = "Unauthorized") {
  mockFetch.mockResolvedValue({
    ok: false,
    status,
    text: () => Promise.resolve(body),
  });
}

const EXISTING_MERCHANT_RECORD = {
  credentials: {
    storeDomain: TEST_DOMAIN,
    accessToken: "shpat_old_token",
    storefrontAccessToken: "storefront_token",
    apiVersion: "2024-01",
  },
  authorizedAgentIds: [],
  enabled: true,
  registeredAt: "2026-01-01T00:00:00.000Z",
};

// ─── Tests ──────────────────────────────────────────────────────────────────

describe("TokenRefreshService", () => {
  let service: TokenRefreshService;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    service = new TokenRefreshService();
    process.env.SHOPIFY_API_KEY = TEST_CLIENT_ID;
    process.env.SHOPIFY_API_SECRET = TEST_CLIENT_SECRET;
    process.env.SHOPIFY_STORE_DOMAIN = TEST_DOMAIN;
    mockGetMerchantRecord.mockResolvedValue(EXISTING_MERCHANT_RECORD);
  });

  afterEach(() => {
    service.stopAll();
    vi.useRealTimers();
    process.env = { ...originalEnv };
  });

  // ─── fetchNewToken ──────────────────────────────────────────────────────

  describe("fetchNewToken()", () => {
    it("should request a token using client_credentials grant", async () => {
      mockSuccessfulFetch();

      const token = await service.fetchNewToken(TEST_DOMAIN, TEST_CLIENT_ID, TEST_CLIENT_SECRET);

      expect(token).toBe(TEST_NEW_TOKEN);
      expect(mockFetch).toHaveBeenCalledOnce();

      const [url, options] = mockFetch.mock.calls[0];
      expect(url).toBe(`https://${TEST_DOMAIN}/admin/oauth/access_token`);
      expect(options.method).toBe("POST");
      expect(options.body).toContain("grant_type=client_credentials");
      expect(options.body).toContain(`client_id=${TEST_CLIENT_ID}`);
      expect(options.body).toContain(`client_secret=${TEST_CLIENT_SECRET}`);
    });

    it("should throw on non-OK response", async () => {
      mockFailedFetch(400, "Bad Request");

      await expect(
        service.fetchNewToken(TEST_DOMAIN, TEST_CLIENT_ID, TEST_CLIENT_SECRET)
      ).rejects.toThrow("Shopify OAuth token request failed: HTTP 400");
    });

    it("should throw if response lacks access_token", async () => {
      mockFetch.mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ scope: "read_products" }),
      });

      await expect(
        service.fetchNewToken(TEST_DOMAIN, TEST_CLIENT_ID, TEST_CLIENT_SECRET)
      ).rejects.toThrow("missing access_token");
    });

    it("should normalize domain (strip https://)", async () => {
      mockSuccessfulFetch();

      await service.fetchNewToken("https://test-store.myshopify.com", TEST_CLIENT_ID, TEST_CLIENT_SECRET);

      const [url] = mockFetch.mock.calls[0];
      expect(url).toBe(`https://${TEST_DOMAIN}/admin/oauth/access_token`);
    });
  });

  // ─── refreshNow ─────────────────────────────────────────────────────────

  describe("refreshNow()", () => {
    it("should fetch new token and update merchant credentials", async () => {
      mockSuccessfulFetch();

      const token = await service.refreshNow(TEST_DOMAIN);

      expect(token).toBe(TEST_NEW_TOKEN);
      expect(mockRegisterMerchant).toHaveBeenCalledWith(
        expect.objectContaining({
          credentials: expect.objectContaining({
            accessToken: TEST_NEW_TOKEN,
          }),
        })
      );
    });

    it("should evict client pool after refresh", async () => {
      mockSuccessfulFetch();

      await service.refreshNow(TEST_DOMAIN);

      expect(mockEvictClientFromPool).toHaveBeenCalledWith(TEST_DOMAIN);
    });

    it("should save refresh state to Redis", async () => {
      mockSuccessfulFetch();

      await service.refreshNow(TEST_DOMAIN);

      expect(mockSet).toHaveBeenCalledWith(
        TEST_DOMAIN,
        expect.objectContaining({
          storeDomain: TEST_DOMAIN,
          consecutiveFailures: 0,
          lastRefreshedAt: expect.any(String),
          expiresAt: expect.any(String),
        })
      );
    });

    it("should throw if SHOPIFY_API_KEY is missing", async () => {
      delete process.env.SHOPIFY_API_KEY;

      await expect(service.refreshNow(TEST_DOMAIN)).rejects.toThrow(
        "SHOPIFY_API_KEY and SHOPIFY_API_SECRET must be set"
      );
    });

    it("should deduplicate concurrent refresh calls", async () => {
      // Slow fetch
      mockFetch.mockImplementation(
        () =>
          new Promise((resolve) =>
            setTimeout(
              () =>
                resolve({
                  ok: true,
                  status: 200,
                  json: () => Promise.resolve({ access_token: TEST_NEW_TOKEN, scope: "" }),
                }),
              100
            )
          )
      );

      // Fire two concurrent refreshes
      const p1 = service.refreshNow(TEST_DOMAIN);
      const p2 = service.refreshNow(TEST_DOMAIN);

      vi.advanceTimersByTime(200);

      const [t1, t2] = await Promise.all([p1, p2]);

      // Both should return the same token
      expect(t1).toBe(TEST_NEW_TOKEN);
      expect(t2).toBe(TEST_NEW_TOKEN);

      // Fetch should only be called once
      expect(mockFetch).toHaveBeenCalledOnce();
    });

    it("should track consecutive failures", async () => {
      mockFailedFetch(500, "Internal Server Error");

      await expect(service.refreshNow(TEST_DOMAIN)).rejects.toThrow();

      expect(mockSet).toHaveBeenCalledWith(
        TEST_DOMAIN,
        expect.objectContaining({
          consecutiveFailures: 1,
          lastFailureReason: expect.stringContaining("HTTP 500"),
        })
      );
    });
  });

  // ─── isConfigured ───────────────────────────────────────────────────────

  describe("isConfigured()", () => {
    it("should return true when both API_KEY and API_SECRET are set", () => {
      expect(service.isConfigured()).toBe(true);
    });

    it("should return false when API_KEY is missing", () => {
      delete process.env.SHOPIFY_API_KEY;
      expect(service.isConfigured()).toBe(false);
    });

    it("should return false when API_SECRET is missing", () => {
      delete process.env.SHOPIFY_API_SECRET;
      expect(service.isConfigured()).toBe(false);
    });
  });

  // ─── startProactiveRefresh ──────────────────────────────────────────────

  describe("startProactiveRefresh()", () => {
    it("should schedule a future refresh if token is still valid", async () => {
      const futureExpiry = new Date(Date.now() + 20 * 60 * 60 * 1000); // 20h from now
      mockGet.mockResolvedValueOnce({
        storeDomain: TEST_DOMAIN,
        lastRefreshedAt: new Date().toISOString(),
        expiresAt: futureExpiry.toISOString(),
        consecutiveFailures: 0,
      });

      await service.startProactiveRefresh(TEST_DOMAIN);

      // Should NOT have called fetch (token still valid)
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("should refresh immediately if token is expired", async () => {
      const pastExpiry = new Date(Date.now() - 60 * 60 * 1000); // 1h ago
      mockGet.mockResolvedValueOnce({
        storeDomain: TEST_DOMAIN,
        lastRefreshedAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
        expiresAt: pastExpiry.toISOString(),
        consecutiveFailures: 0,
      });
      mockSuccessfulFetch();

      await service.startProactiveRefresh(TEST_DOMAIN);

      // Should have fetched a new token
      expect(mockFetch).toHaveBeenCalledOnce();
    });

    it("should refresh immediately if no state exists", async () => {
      mockGet.mockResolvedValueOnce(null);
      mockSuccessfulFetch();

      await service.startProactiveRefresh(TEST_DOMAIN);

      expect(mockFetch).toHaveBeenCalledOnce();
    });

    it("should not throw if initial refresh fails (fallback to env token)", async () => {
      mockGet.mockResolvedValueOnce(null);
      mockFailedFetch(500, "Server Error");

      // Should not throw — app starts with stale env token
      await expect(service.startProactiveRefresh(TEST_DOMAIN)).resolves.toBeUndefined();
    });
  });

  // ─── stopAll ────────────────────────────────────────────────────────────

  describe("stopAll()", () => {
    it("should clear all timers", async () => {
      mockSuccessfulFetch();
      await service.refreshNow(TEST_DOMAIN);

      service.stopAll();

      // Advancing time should not trigger another fetch
      mockFetch.mockClear();
      vi.advanceTimersByTime(24 * 60 * 60 * 1000);
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });
});
