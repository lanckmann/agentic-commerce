/**
 * Lifecycle Tracking Unit Tests
 * ─────────────────────────────
 * Tests for merchant lifecycle (time-to-value) tracking:
 *   - recordMerchantInstall
 *   - recordFirstAiOrder
 *   - getMerchantLifecycle
 *   - getLifecycleAggregation
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

// ─── Mock Redis Store ──────────────────────────────────────────────────────

const mockStore = new Map<string, string>();

vi.mock("../../src/cache/redisClient.js", () => {
  class MockRedisStore<T> {
    private prefix: string;
    constructor(prefix: string, _ttl?: number) {
      this.prefix = prefix;
    }
    private getKey(key: string): string {
      return `${this.prefix}:${key}`;
    }
    async set(key: string, value: T): Promise<void> {
      mockStore.set(this.getKey(key), JSON.stringify(value));
    }
    async get(key: string): Promise<T | null> {
      const data = mockStore.get(this.getKey(key));
      return data ? (JSON.parse(data) as T) : null;
    }
    async delete(key: string): Promise<boolean> {
      return mockStore.delete(this.getKey(key));
    }
    async exists(key: string): Promise<boolean> {
      return mockStore.has(this.getKey(key));
    }
    async setNX(key: string, value: T): Promise<boolean> {
      const k = this.getKey(key);
      if (mockStore.has(k)) return false;
      mockStore.set(k, JSON.stringify(value));
      return true;
    }
    async getTTL(): Promise<number> {
      return 86400;
    }
    async setWithTimestamp(key: string, value: T): Promise<void> {
      await this.set(key, value);
    }
  }

  return {
    RedisStore: MockRedisStore,
    getRedisClient: vi.fn(() => ({})),
    closeRedisConnection: vi.fn(),
    TTL: {
      OAUTH_CODE: 600,
      ACCESS_TOKEN: 3600,
      FEED_CACHE: 900,
      SESSION: 86400,
      PARTNER_CONFIG: 3600,
      IDEMPOTENCY: 86400,
      SEMANTIC_INDEX: 604800,
    },
    oauthCodeStore: new MockRedisStore("oauth:code"),
    accessTokenStore: new MockRedisStore("oauth:token"),
    feedCacheStore: new MockRedisStore("feed:cache"),
    partnerConfigStore: new MockRedisStore("partner:config"),
    semanticIndexStore: new MockRedisStore("semantic:index"),
    idempotencyStore: new MockRedisStore("idempotency"),
  };
});

vi.mock("../../src/utils/logger.js", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// ─── Import after mocks ────────────────────────────────────────────────────

const {
  recordMerchantInstall,
  recordFirstAiOrder,
  getMerchantLifecycle,
  getLifecycleAggregation,
} = await import("../../src/services/analyticsService.js");

// ─── Test Suite ────────────────────────────────────────────────────────────

beforeEach(() => {
  mockStore.clear();
});

describe("recordMerchantInstall", () => {
  test("records a new merchant installation", async () => {
    await recordMerchantInstall("test-shop.myshopify.com");

    const lifecycle = await getMerchantLifecycle("test-shop.myshopify.com");
    expect(lifecycle).not.toBeNull();
    expect(lifecycle!.merchant_domain).toBe("test-shop.myshopify.com");
    expect(lifecycle!.merchant_installed_at).toBeTruthy();
    expect(lifecycle!.first_ai_order_at).toBeNull();
    expect(lifecycle!.time_to_first_value_hours).toBeNull();
  });

  test("is idempotent — does not overwrite existing install", async () => {
    await recordMerchantInstall("test-shop.myshopify.com");
    const first = await getMerchantLifecycle("test-shop.myshopify.com");
    const firstTimestamp = first!.merchant_installed_at;

    // Wait a tiny bit to get a different timestamp
    await new Promise((r) => setTimeout(r, 10));
    await recordMerchantInstall("test-shop.myshopify.com");

    const second = await getMerchantLifecycle("test-shop.myshopify.com");
    expect(second!.merchant_installed_at).toBe(firstTimestamp);
  });

  test("tracks multiple merchants independently", async () => {
    await recordMerchantInstall("shop-a.myshopify.com");
    await recordMerchantInstall("shop-b.myshopify.com");

    const a = await getMerchantLifecycle("shop-a.myshopify.com");
    const b = await getMerchantLifecycle("shop-b.myshopify.com");
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(a!.merchant_domain).toBe("shop-a.myshopify.com");
    expect(b!.merchant_domain).toBe("shop-b.myshopify.com");
  });
});

describe("recordFirstAiOrder", () => {
  test("records first order and computes time-to-value", async () => {
    // Set install time to 48 hours ago
    const installTime = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
    const lifecycle = {
      merchant_domain: "test-shop.myshopify.com",
      merchant_installed_at: installTime,
      first_ai_order_at: null,
      time_to_first_value_hours: null,
    };

    // Manually seed the store (simulate previous install)
    mockStore.set(
      "analytics:lifecycle:test-shop.myshopify.com",
      JSON.stringify(lifecycle)
    );
    // Also add to index
    mockStore.set(
      "analytics:lifecycle:index:all_merchants",
      JSON.stringify(["test-shop.myshopify.com"])
    );

    await recordFirstAiOrder("test-shop.myshopify.com");

    const updated = await getMerchantLifecycle("test-shop.myshopify.com");
    expect(updated!.first_ai_order_at).not.toBeNull();
    expect(updated!.time_to_first_value_hours).toBeGreaterThan(47);
    expect(updated!.time_to_first_value_hours).toBeLessThan(49);
  });

  test("is idempotent — does not overwrite first order", async () => {
    await recordMerchantInstall("test-shop.myshopify.com");
    await recordFirstAiOrder("test-shop.myshopify.com");

    const first = await getMerchantLifecycle("test-shop.myshopify.com");
    const firstOrderAt = first!.first_ai_order_at;

    await new Promise((r) => setTimeout(r, 10));
    await recordFirstAiOrder("test-shop.myshopify.com");

    const second = await getMerchantLifecycle("test-shop.myshopify.com");
    expect(second!.first_ai_order_at).toBe(firstOrderAt);
  });

  test("handles order before tracked install gracefully", async () => {
    // No prior install recorded
    await recordFirstAiOrder("new-shop.myshopify.com");

    const lifecycle = await getMerchantLifecycle("new-shop.myshopify.com");
    expect(lifecycle).not.toBeNull();
    expect(lifecycle!.first_ai_order_at).not.toBeNull();
    expect(lifecycle!.time_to_first_value_hours).toBe(0);
  });
});

describe("getMerchantLifecycle", () => {
  test("returns null for unknown merchant", async () => {
    const result = await getMerchantLifecycle("nonexistent.myshopify.com");
    expect(result).toBeNull();
  });

  test("returns lifecycle data for known merchant", async () => {
    await recordMerchantInstall("known-shop.myshopify.com");
    const result = await getMerchantLifecycle("known-shop.myshopify.com");

    expect(result).toEqual(
      expect.objectContaining({
        merchant_domain: "known-shop.myshopify.com",
        first_ai_order_at: null,
        time_to_first_value_hours: null,
      })
    );
  });
});

describe("getLifecycleAggregation", () => {
  test("returns empty aggregation when no merchants tracked", async () => {
    const agg = await getLifecycleAggregation();

    expect(agg.total_merchants).toBe(0);
    expect(agg.merchants_with_first_order).toBe(0);
    expect(agg.activation_rate).toBe(0);
    expect(agg.median_time_to_value_hours).toBeNull();
    expect(agg.avg_time_to_value_hours).toBeNull();
    expect(agg.p90_time_to_value_hours).toBeNull();
  });

  test("computes correct aggregation with mixed merchants", async () => {
    const now = Date.now();

    // Merchant A: installed 60 days ago, first order at 24h
    const merchantA = {
      merchant_domain: "shop-a.myshopify.com",
      merchant_installed_at: new Date(now - 60 * 86400000).toISOString(),
      first_ai_order_at: new Date(now - 60 * 86400000 + 24 * 3600000).toISOString(),
      time_to_first_value_hours: 24,
    };

    // Merchant B: installed 60 days ago, first order at 72h
    const merchantB = {
      merchant_domain: "shop-b.myshopify.com",
      merchant_installed_at: new Date(now - 60 * 86400000).toISOString(),
      first_ai_order_at: new Date(now - 60 * 86400000 + 72 * 3600000).toISOString(),
      time_to_first_value_hours: 72,
    };

    // Merchant C: installed 60 days ago, no order yet
    const merchantC = {
      merchant_domain: "shop-c.myshopify.com",
      merchant_installed_at: new Date(now - 60 * 86400000).toISOString(),
      first_ai_order_at: null,
      time_to_first_value_hours: null,
    };

    // Seed the stores
    mockStore.set("analytics:lifecycle:shop-a.myshopify.com", JSON.stringify(merchantA));
    mockStore.set("analytics:lifecycle:shop-b.myshopify.com", JSON.stringify(merchantB));
    mockStore.set("analytics:lifecycle:shop-c.myshopify.com", JSON.stringify(merchantC));
    mockStore.set(
      "analytics:lifecycle:index:all_merchants",
      JSON.stringify(["shop-a.myshopify.com", "shop-b.myshopify.com", "shop-c.myshopify.com"])
    );

    const agg = await getLifecycleAggregation();

    expect(agg.total_merchants).toBe(3);
    expect(agg.merchants_with_first_order).toBe(2);
    expect(agg.merchants_without_first_order).toBe(1);
    expect(agg.activation_rate).toBe(66.67);

    // Median of [24, 72] = 48
    expect(agg.median_time_to_value_hours).toBe(48);
    // Avg of [24, 72] = 48
    expect(agg.avg_time_to_value_hours).toBe(48);

    // Cohort: all installed 60 days ago, so eligible for J7, J14, J30
    // Merchant A got order at 24h (within 7 days) ✓
    // Merchant B got order at 72h (within 7 days) ✓
    expect(agg.cohort_activation.day_7.count).toBe(2);
    expect(agg.cohort_activation.day_7.percent).toBe(66.67);

    // Recent activations
    expect(agg.recent_activations.length).toBe(2);
  });

  test("computes median correctly for odd number of values", async () => {
    const now = Date.now();

    const merchants = [
      { domain: "s1.myshopify.com", ttv: 10 },
      { domain: "s2.myshopify.com", ttv: 20 },
      { domain: "s3.myshopify.com", ttv: 30 },
    ];

    const index: string[] = [];
    for (const m of merchants) {
      const lc = {
        merchant_domain: m.domain,
        merchant_installed_at: new Date(now - 90 * 86400000).toISOString(),
        first_ai_order_at: new Date(now - 90 * 86400000 + m.ttv * 3600000).toISOString(),
        time_to_first_value_hours: m.ttv,
      };
      mockStore.set(`analytics:lifecycle:${m.domain}`, JSON.stringify(lc));
      index.push(m.domain);
    }
    mockStore.set("analytics:lifecycle:index:all_merchants", JSON.stringify(index));

    const agg = await getLifecycleAggregation();

    // Median of [10, 20, 30] = 20
    expect(agg.median_time_to_value_hours).toBe(20);
    // P90 = index floor(3 * 0.9) = index 2 = 30
    expect(agg.p90_time_to_value_hours).toBe(30);
  });

  test("cohort activation excludes merchants installed too recently", async () => {
    const now = Date.now();

    // Merchant installed 3 days ago with first order at 1h
    const recentMerchant = {
      merchant_domain: "recent.myshopify.com",
      merchant_installed_at: new Date(now - 3 * 86400000).toISOString(),
      first_ai_order_at: new Date(now - 3 * 86400000 + 1 * 3600000).toISOString(),
      time_to_first_value_hours: 1,
    };

    mockStore.set("analytics:lifecycle:recent.myshopify.com", JSON.stringify(recentMerchant));
    mockStore.set("analytics:lifecycle:index:all_merchants", JSON.stringify(["recent.myshopify.com"]));

    const agg = await getLifecycleAggregation();

    // Not eligible for 7-day cohort (installed only 3 days ago)
    expect(agg.cohort_activation.day_7.count).toBe(0);
    expect(agg.cohort_activation.day_7.percent).toBe(0);

    // But should still appear in recent activations
    expect(agg.recent_activations.length).toBe(1);
    expect(agg.total_merchants).toBe(1);
    expect(agg.merchants_with_first_order).toBe(1);
  });
});
