// @ts-nocheck
/**
 * Unit tests for Email Service (Transactional Emails)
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
  sendWelcomeEmail,
  sendFirstAiOrderEmail,
  sendWeeklyReportEmail,
} = await import('../../src/services/emailService.js');

const SHOP = 'test-store.myshopify.com';
const EMAIL = 'merchant@test-store.com';

describe('Email Service', () => {
  beforeEach(() => {
    mockStore = {};
    process.env.EMAIL_TRANSPORT = 'console';
  });

  describe('sendWelcomeEmail', () => {
    it('should send a welcome email successfully', async () => {
      const result = await sendWelcomeEmail(SHOP, EMAIL, 'Test Store');
      expect(result.success).toBe(true);
      expect(result.messageId).toBeDefined();
    });

    it('should deduplicate within 7-day window', async () => {
      // First send
      const result1 = await sendWelcomeEmail(SHOP, EMAIL, 'Test Store');
      expect(result1.success).toBe(true);
      expect(result1.messageId).not.toBe('deduped');

      // Second send (should be deduped)
      const result2 = await sendWelcomeEmail(SHOP, EMAIL, 'Test Store');
      expect(result2.success).toBe(true);
      expect(result2.messageId).toBe('deduped');
    });

    it('should send to different merchants independently', async () => {
      const result1 = await sendWelcomeEmail('store1.myshopify.com', EMAIL, 'Store 1');
      const result2 = await sendWelcomeEmail('store2.myshopify.com', EMAIL, 'Store 2');

      expect(result1.messageId).not.toBe('deduped');
      expect(result2.messageId).not.toBe('deduped');
    });
  });

  describe('sendFirstAiOrderEmail', () => {
    it('should send first AI order email successfully', async () => {
      const result = await sendFirstAiOrderEmail(SHOP, EMAIL, 'Test Store', 'ORD-123', '€49.99');
      expect(result.success).toBe(true);
      expect(result.messageId).toBeDefined();
    });

    it('should deduplicate (only one first AI order email ever)', async () => {
      const result1 = await sendFirstAiOrderEmail(SHOP, EMAIL, 'Test Store', 'ORD-1', '€10');
      const result2 = await sendFirstAiOrderEmail(SHOP, EMAIL, 'Test Store', 'ORD-2', '€20');

      expect(result1.messageId).not.toBe('deduped');
      expect(result2.messageId).toBe('deduped');
    });
  });

  describe('sendWeeklyReportEmail', () => {
    it('should send weekly report email successfully', async () => {
      const result = await sendWeeklyReportEmail(SHOP, EMAIL, {
        shopName: 'Test Store',
        periodStart: '2025-01-01',
        periodEnd: '2025-01-07',
        aiViews: 500,
        aiCarts: 80,
        aiOrders: 15,
        aiRevenue: 750.50,
        currency: 'EUR',
        viewToCartRate: 16,
        cartToOrderRate: 18.75,
        topProduct: 'T-Shirt Bio',
        topAgent: 'ChatGPT',
      });

      expect(result.success).toBe(true);
    });

    it('should deduplicate within 6-day window', async () => {
      const reportData = {
        shopName: 'Test Store',
        periodStart: '2025-01-01',
        periodEnd: '2025-01-07',
        aiViews: 100,
        aiCarts: 20,
        aiOrders: 5,
        aiRevenue: 250,
        currency: 'USD',
        viewToCartRate: 20,
        cartToOrderRate: 25,
      };

      const result1 = await sendWeeklyReportEmail(SHOP, EMAIL, reportData);
      const result2 = await sendWeeklyReportEmail(SHOP, EMAIL, reportData);

      expect(result1.messageId).not.toBe('deduped');
      expect(result2.messageId).toBe('deduped');
    });
  });
});
