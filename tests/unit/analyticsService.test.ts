// @ts-nocheck
/**
 * Unit tests for Analytics Service (AI Funnel Tracking)
 * @vitest-environment node
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

// Mock Redis
let mockStore: Record<string, unknown> = {};

vi.mock('../../src/cache/redisClient.js', () => ({
  RedisStore: vi.fn().mockImplementation(function(this: any) {
    this.get = vi.fn().mockImplementation(
      async (key: string) => mockStore[key] || null
    ) as any;
    this.set = vi.fn().mockImplementation(
      async (key: string, value: unknown) => { mockStore[key] = value; }
    ) as any;
    this.delete = vi.fn().mockImplementation(
      async (key: string) => { delete mockStore[key]; }
    ) as any;
  }),
  getRedisClient: vi.fn(),
}));

const {
  recordFunnelEvent,
  trackAiView,
  trackAiCart,
  trackAiOrder,
  getFunnelSummary,
} = await import('../../src/services/analyticsService.js');

const SHOP = 'test-store.myshopify.com';

describe('Analytics Service', () => {
  beforeEach(() => {
    mockStore = {};
  });

  describe('recordFunnelEvent', () => {
    it('should record an ai_view event', async () => {
      const today = new Date().toISOString().slice(0, 10);
      await recordFunnelEvent({
        stage: 'ai_view',
        merchantDomain: SHOP,
        agentId: 'chatgpt',
        productId: 'prod-123',
        timestamp: new Date().toISOString(),
      });

      const key = `${SHOP}:${today}`;
      const stored = mockStore[key] as any;
      expect(stored).toBeDefined();
      expect(stored.ai_views).toBe(1);
      expect(stored.ai_carts).toBe(0);
      expect(stored.ai_orders).toBe(0);
    });

    it('should record an ai_cart event', async () => {
      const today = new Date().toISOString().slice(0, 10);
      await recordFunnelEvent({
        stage: 'ai_cart',
        merchantDomain: SHOP,
        agentId: 'claude',
        revenue: 29.99,
        currency: 'USD',
        timestamp: new Date().toISOString(),
      });

      const key = `${SHOP}:${today}`;
      const stored = mockStore[key] as any;
      expect(stored).toBeDefined();
      expect(stored.ai_carts).toBe(1);
    });

    it('should record an ai_order event with revenue', async () => {
      const today = new Date().toISOString().slice(0, 10);
      await recordFunnelEvent({
        stage: 'ai_order',
        merchantDomain: SHOP,
        agentId: 'gemini',
        revenue: 59.99,
        currency: 'EUR',
        timestamp: new Date().toISOString(),
      });

      const key = `${SHOP}:${today}`;
      const stored = mockStore[key] as any;
      expect(stored).toBeDefined();
      expect(stored.ai_orders).toBe(1);
      expect(stored.revenue).toBe(59.99);
    });

    it('should accumulate multiple events on same day', async () => {
      const today = new Date().toISOString().slice(0, 10);

      await recordFunnelEvent({ stage: 'ai_view', merchantDomain: SHOP, agentId: 'a1', timestamp: new Date().toISOString() });
      await recordFunnelEvent({ stage: 'ai_view', merchantDomain: SHOP, agentId: 'a2', timestamp: new Date().toISOString() });
      await recordFunnelEvent({ stage: 'ai_cart', merchantDomain: SHOP, agentId: 'a1', timestamp: new Date().toISOString() });

      const key = `${SHOP}:${today}`;
      const stored = mockStore[key] as any;
      expect(stored.ai_views).toBe(2);
      expect(stored.ai_carts).toBe(1);
    });
  });

  describe('trackAiView', () => {
    it('should call recordFunnelEvent with ai_view stage', async () => {
      await trackAiView(SHOP, 'chatgpt', 'prod-1');
      const today = new Date().toISOString().slice(0, 10);
      const key = `${SHOP}:${today}`;
      expect((mockStore[key] as any).ai_views).toBe(1);
    });
  });

  describe('trackAiCart', () => {
    it('should call recordFunnelEvent with ai_cart stage', async () => {
      await trackAiCart(SHOP, 'claude', 'session-1', 49.99, 'USD');
      const today = new Date().toISOString().slice(0, 10);
      const key = `${SHOP}:${today}`;
      expect((mockStore[key] as any).ai_carts).toBe(1);
    });
  });

  describe('trackAiOrder', () => {
    it('should call recordFunnelEvent with ai_order stage and revenue', async () => {
      await trackAiOrder(SHOP, 'gemini', 99.99, 'EUR');
      const today = new Date().toISOString().slice(0, 10);
      const key = `${SHOP}:${today}`;
      expect((mockStore[key] as any).ai_orders).toBe(1);
      expect((mockStore[key] as any).revenue).toBe(99.99);
    });
  });

  describe('getFunnelSummary', () => {
    it('should return empty summary when no data', async () => {
      const summary = await getFunnelSummary(SHOP, 7);
      expect(summary.totals.ai_views).toBe(0);
      expect(summary.totals.ai_carts).toBe(0);
      expect(summary.totals.ai_orders).toBe(0);
      expect(summary.totals.total_revenue).toBe(0);
      expect(summary.daily.length).toBe(7);
      expect(summary.conversion_rates.view_to_cart).toBe(0);
    });

    it('should aggregate daily stats and compute conversion rates', async () => {
      const today = new Date().toISOString().slice(0, 10);
      const key = `${SHOP}:${today}`;

      // Seed data
      mockStore[key] = {
        date: today,
        ai_views: 100,
        ai_carts: 20,
        ai_orders: 5,
        revenue: 250.0,
        currency: 'EUR',
      };

      const summary = await getFunnelSummary(SHOP, 1);
      expect(summary.totals.ai_views).toBe(100);
      expect(summary.totals.ai_carts).toBe(20);
      expect(summary.totals.ai_orders).toBe(5);
      expect(summary.totals.total_revenue).toBe(250.0);
      expect(summary.conversion_rates.view_to_cart).toBe(20);
      expect(summary.conversion_rates.cart_to_order).toBe(25);
      expect(summary.conversion_rates.view_to_order).toBe(5);
    });

    it('should include correct period start/end dates', async () => {
      const summary = await getFunnelSummary(SHOP, 30);
      expect(summary.period.start).toBeDefined();
      expect(summary.period.end).toBeDefined();
      expect(new Date(summary.period.end).getTime()).toBeGreaterThanOrEqual(
        new Date(summary.period.start).getTime()
      );
    });
  });
});
