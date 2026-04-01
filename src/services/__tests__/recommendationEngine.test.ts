/**
 * Recommendation Engine Tests
 *
 * Tests for hybrid scoring, cold start handling, epsilon-greedy exploration,
 * and quality metrics (NDCG@10, diversity, coverage).
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { UCPCatalogItem } from "../../types/ucp.types.js";

// Mock Redis stores
vi.mock("../../cache/redisClient.js", () => {
  const mockStoreData = new Map<string, Map<string, unknown>>();

  class MockRedisStore<T> {
    prefix: string;
    defaultTTL: number;

    constructor(prefix: string, defaultTTL: number = 3600) {
      this.prefix = prefix;
      this.defaultTTL = defaultTTL;
      if (!mockStoreData.has(prefix)) {
        mockStoreData.set(prefix, new Map());
      }
    }

    async get(key: string): Promise<T | null> {
      const store = mockStoreData.get(this.prefix);
      return (store?.get(key) as T) ?? null;
    }

    async set(key: string, value: T): Promise<void> {
      const store = mockStoreData.get(this.prefix);
      store?.set(key, value);
    }

    async delete(key: string): Promise<boolean> {
      const store = mockStoreData.get(this.prefix);
      return store?.delete(key) ?? false;
    }

    static clearAll() {
      mockStoreData.clear();
    }

    static setMockData(prefix: string, key: string, value: unknown) {
      if (!mockStoreData.has(prefix)) {
        mockStoreData.set(prefix, new Map());
      }
      mockStoreData.get(prefix)?.set(key, value);
    }
  }

  return {
    RedisStore: MockRedisStore,
    getRedisClient: vi.fn(),
  };
});

// Mock logger
vi.mock("../../utils/logger.js", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock recommendationAnalytics
vi.mock("../recommendationAnalytics.js", () => ({
  getProductScores: vi.fn().mockResolvedValue({
    scores: new Map(),
    metadata: {
      totalProducts: 0,
      avgScore: 1,
      computedAt: new Date().toISOString(),
      fromCache: false,
    },
    newProductIds: new Set(),
  }),
  getLowPerformers: vi.fn().mockResolvedValue(new Set()),
  incrementCtrShown: vi.fn().mockResolvedValue(undefined),
}));

// Mock metrics
vi.mock("../../lib/metrics.js", () => ({
  metrics: {
    recordRecoShown: vi.fn(),
    recordRecoFeedbackScore: vi.fn(),
    recordRecoDiversityInjected: vi.fn(),
  },
}));

// Import after mocks are set up
import {
  RecommendationEngine,
  getRecommendationEngine,
  resetRecommendationEngine,
} from "../recommendationEngine.js";
import { RedisStore } from "../../cache/redisClient.js";

// Helper to create mock UCPCatalogItem
function createMockItem(overrides: Partial<UCPCatalogItem> = {}): UCPCatalogItem {
  return {
    item_id: `gid://shopify/Product/${Math.random().toString(36).slice(2)}`,
    title: "Test Product",
    description: "A test product description",
    url: "https://test.myshopify.com/products/test",
    price: { value: 29.99, priceCurrency: "USD" },
    category: "Electronics",
    brand: "TestBrand",
    availability: "InStock",
    ...overrides,
  };
}

// Helper to set mock Redis data
function setMockRecoData(date: string, data: {
  shown?: Record<string, number>;
  cart?: Record<string, number>;
  converted?: Record<string, number>;
  revenue?: Record<string, number>;
}) {
  const MockStore = RedisStore as unknown as {
    setMockData: (prefix: string, key: string, value: unknown) => void;
  };

  if (data.shown) {
    MockStore.setMockData("analytics:reco:shown", date, data.shown);
  }
  if (data.cart) {
    MockStore.setMockData("analytics:reco:cart", date, data.cart);
  }
  if (data.converted) {
    MockStore.setMockData("analytics:reco:converted", date, data.converted);
  }
  if (data.revenue) {
    MockStore.setMockData("analytics:reco:revenue", date, data.revenue);
  }
}

describe("RecommendationEngine", () => {
  beforeEach(() => {
    vi.resetModules();
    resetRecommendationEngine();
    (RedisStore as unknown as { clearAll: () => void }).clearAll();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe("Hybrid Scoring", () => {
    it("should calculate higher scores for products with better conversion rates", async () => {
      const today = new Date().toISOString().slice(0, 10);

      // Product A: 50% conversion rate (5/10)
      // Product B: 10% conversion rate (1/10)
      setMockRecoData(today, {
        shown: { "prod-a": 10, "prod-b": 10 },
        converted: { "prod-a": 5, "prod-b": 1 },
      });

      const engine = new RecommendationEngine({
        conversionWeight: 1.0,
        freshnessWeight: 0,
        diversityWeight: 0,
        explorationEpsilon: 0, // Disable exploration for deterministic test
      });

      const items = [
        createMockItem({ item_id: "prod-a", title: "Product A" }),
        createMockItem({ item_id: "prod-b", title: "Product B" }),
      ];

      const result = await engine.reRankResults(items);

      // Product A should be ranked first due to higher conversion
      expect(result.items[0].item_id).toBe("prod-a");
      expect(result.items[1].item_id).toBe("prod-b");
    });

    it("should boost fresher products with freshness weight", async () => {
      const today = new Date().toISOString().slice(0, 10);
      const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);

      // prod-a is newer (first seen today), prod-b is older (first seen 30 days ago)
      // Both need >= 10 shown to avoid cold start
      setMockRecoData(today, {
        shown: { "prod-a": 20 },
        converted: { "prod-a": 4 },
      });
      setMockRecoData(thirtyDaysAgo, {
        shown: { "prod-b": 20 },
        converted: { "prod-b": 4 },
      });

      const engine = new RecommendationEngine({
        conversionWeight: 0,
        freshnessWeight: 1.0,
        diversityWeight: 0,
        explorationEpsilon: 0,
        coldStartThreshold: 10,
      });

      const items = [
        createMockItem({ item_id: "prod-b", title: "Old Product" }),
        createMockItem({ item_id: "prod-a", title: "New Product" }),
      ];

      const result = await engine.reRankResults(items);

      // Newer product should rank higher
      expect(result.items[0].item_id).toBe("prod-a");
    });

    it("should penalize over-represented products with diversity weight", async () => {
      const today = new Date().toISOString().slice(0, 10);

      // Product A shown 100 times (over-represented)
      // Product B shown 20 times (under-represented but above cold start)
      setMockRecoData(today, {
        shown: { "prod-a": 100, "prod-b": 20 },
        converted: { "prod-a": 20, "prod-b": 4 }, // Same 20% conversion rate
      });

      const engine = new RecommendationEngine({
        conversionWeight: 0,
        freshnessWeight: 0,
        diversityWeight: 1.0,
        explorationEpsilon: 0,
        coldStartThreshold: 10,
      });

      const items = [
        createMockItem({ item_id: "prod-a", title: "Over-shown Product" }),
        createMockItem({ item_id: "prod-b", title: "Under-shown Product" }),
      ];

      const result = await engine.reRankResults(items);

      // Under-shown product should rank higher due to diversity boost
      expect(result.items[0].item_id).toBe("prod-b");
    });
  });

  describe("Cold Start Handling", () => {
    it("should use semantic similarity for products with < 10 impressions", async () => {
      const today = new Date().toISOString().slice(0, 10);

      // High-converting reference product
      setMockRecoData(today, {
        shown: { "ref-prod": 100 },
        converted: { "ref-prod": 30 },
      });

      // Set metadata for reference product
      const MockStore = RedisStore as unknown as {
        setMockData: (prefix: string, key: string, value: unknown) => void;
      };
      MockStore.setMockData("analytics:reco:meta", "ref-prod", {
        firstSeenDate: today,
        category: "Electronics",
        tags: ["wireless", "bluetooth", "audio"],
        price: 50,
      });

      const engine = new RecommendationEngine({
        coldStartThreshold: 10,
        explorationEpsilon: 0,
      });

      // New product with similar attributes (cold start)
      const newProduct = createMockItem({
        item_id: "new-prod",
        title: "Wireless Bluetooth Headphones",
        category: "Electronics",
        material: ["wireless", "bluetooth"],
        price: { value: 55, priceCurrency: "USD" },
      });

      // Dissimilar product (also cold start)
      const dissimilarProduct = createMockItem({
        item_id: "dissimilar-prod",
        title: "Kitchen Knife Set",
        category: "Kitchen",
        material: ["steel"],
        price: { value: 200, priceCurrency: "USD" },
      });

      const result = await engine.reRankResults([dissimilarProduct, newProduct]);

      // Both should be marked as cold start
      expect(result.metrics.coldStartProducts).toBe(2);
    });

    it("should flag cold start products in metrics", async () => {
      const engine = new RecommendationEngine({ coldStartThreshold: 10 });

      const items = [
        createMockItem({ item_id: "new-1" }),
        createMockItem({ item_id: "new-2" }),
        createMockItem({ item_id: "new-3" }),
      ];

      const result = await engine.reRankResults(items);

      expect(result.metrics.coldStartProducts).toBe(3);
      expect(result.metrics.totalScoredProducts).toBe(3);
    });
  });

  describe("Epsilon-Greedy Exploration", () => {
    it("should apply exploration when epsilon > 0", async () => {
      const engine = new RecommendationEngine({
        explorationEpsilon: 0.2, // 20% exploration
      });

      const items = Array.from({ length: 10 }, (_, i) =>
        createMockItem({ item_id: `prod-${i}`, title: `Product ${i}` })
      );

      const result = await engine.reRankResults(items);

      expect(result.appliedExploration).toBe(true);
      expect(result.explorationCount).toBeGreaterThan(0);
      expect(result.explorationCount).toBeLessThanOrEqual(2); // 20% of 10
    });

    it("should not apply exploration when epsilon = 0", async () => {
      const engine = new RecommendationEngine({
        explorationEpsilon: 0,
      });

      const items = Array.from({ length: 10 }, (_, i) =>
        createMockItem({ item_id: `prod-${i}` })
      );

      const result = await engine.reRankResults(items);

      expect(result.explorationCount).toBe(0);
    });

    it("should maintain result count after exploration", async () => {
      const engine = new RecommendationEngine({
        explorationEpsilon: 0.3,
      });

      const items = Array.from({ length: 15 }, (_, i) =>
        createMockItem({ item_id: `prod-${i}` })
      );

      const result = await engine.reRankResults(items);

      expect(result.items.length).toBe(15);
    });
  });

  describe("Quality Metrics", () => {
    it("should calculate diversity as unique categories in top 10", async () => {
      const engine = new RecommendationEngine({ explorationEpsilon: 0 });

      const items = [
        createMockItem({ item_id: "p1", category: "Electronics" }),
        createMockItem({ item_id: "p2", category: "Electronics" }),
        createMockItem({ item_id: "p3", category: "Clothing" }),
        createMockItem({ item_id: "p4", category: "Home" }),
        createMockItem({ item_id: "p5", category: "Electronics" }),
        createMockItem({ item_id: "p6", category: "Sports" }),
      ];

      const result = await engine.reRankResults(items);

      // 4 unique categories: Electronics, Clothing, Home, Sports
      expect(result.metrics.diversity).toBe(4);
    });

    it("should calculate NDCG@10 based on conversion scores", async () => {
      const today = new Date().toISOString().slice(0, 10);

      setMockRecoData(today, {
        shown: { "p1": 20, "p2": 20, "p3": 20 },
        converted: { "p1": 10, "p2": 5, "p3": 1 },
      });

      const engine = new RecommendationEngine({ explorationEpsilon: 0 });

      const items = [
        createMockItem({ item_id: "p1" }),
        createMockItem({ item_id: "p2" }),
        createMockItem({ item_id: "p3" }),
      ];

      const result = await engine.reRankResults(items);

      // NDCG should be between 0 and 1
      expect(result.metrics.ndcg10).toBeGreaterThanOrEqual(0);
      expect(result.metrics.ndcg10).toBeLessThanOrEqual(1);
    });

    it("should calculate coverage as percentage of shown products", async () => {
      const today = new Date().toISOString().slice(0, 10);

      setMockRecoData(today, {
        shown: { "p1": 5, "p2": 3, "p3": 1 }, // 3 products shown
      });

      const engine = new RecommendationEngine();

      const items = [createMockItem({ item_id: "p1" })];
      // reRankResults signature: (items, sessionId?, totalCatalogSize?)
      const result = await engine.reRankResults(items, undefined, 10); // Catalog size = 10

      // 3 out of 10 = 30%
      expect(result.metrics.coverage).toBe(30);
    });

    it("should return metrics timestamp", async () => {
      const engine = new RecommendationEngine();
      const items = [createMockItem()];

      const result = await engine.reRankResults(items);

      expect(result.metrics.calculatedAt).toBeDefined();
      expect(new Date(result.metrics.calculatedAt).getTime()).toBeLessThanOrEqual(Date.now());
    });
  });

  describe("Edge Cases", () => {
    it("should handle empty input array", async () => {
      const engine = new RecommendationEngine();

      const result = await engine.reRankResults([]);

      expect(result.items).toEqual([]);
      expect(result.metrics.totalScoredProducts).toBe(0);
      expect(result.metrics.ndcg10).toBe(0);
    });

    it("should handle single item", async () => {
      const engine = new RecommendationEngine();

      const items = [createMockItem({ item_id: "single" })];
      const result = await engine.reRankResults(items);

      expect(result.items.length).toBe(1);
      expect(result.items[0].item_id).toBe("single");
    });

    it("should preserve item data after re-ranking", async () => {
      const engine = new RecommendationEngine();

      const originalItem = createMockItem({
        item_id: "preserve-test",
        title: "Original Title",
        price: { value: 99.99, priceCurrency: "EUR" },
        brand: "OriginalBrand",
      });

      const result = await engine.reRankResults([originalItem]);

      expect(result.items[0].title).toBe("Original Title");
      expect(result.items[0].price.value).toBe(99.99);
      expect(result.items[0].brand).toBe("OriginalBrand");
    });
  });

  describe("Singleton Pattern", () => {
    it("should return same instance from getRecommendationEngine", () => {
      const engine1 = getRecommendationEngine();
      const engine2 = getRecommendationEngine();

      expect(engine1).toBe(engine2);
    });

    it("should create new instance after reset", () => {
      const engine1 = getRecommendationEngine();
      resetRecommendationEngine();
      const engine2 = getRecommendationEngine();

      expect(engine1).not.toBe(engine2);
    });
  });

  describe("Cache Management", () => {
    it("should clear cache when clearCache is called", async () => {
      const engine = new RecommendationEngine();

      // Load some data
      const items = [createMockItem()];
      await engine.reRankResults(items);

      // Clear cache
      engine.clearCache();

      // Engine should still work after cache clear
      const result = await engine.reRankResults(items);
      expect(result.items.length).toBe(1);
    });
  });
});
