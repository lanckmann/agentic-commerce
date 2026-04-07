/**
 * Tests unitaires pour le webhook APP_SUBSCRIPTIONS_UPDATE
 * @vitest-environment node
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

// Mock logger to avoid env validation issues
vi.mock('../../src/utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock Redis before importing the module
const mockRedisGet = vi.fn().mockResolvedValue(null);
const mockRedisSet = vi.fn().mockResolvedValue(undefined);
const mockRedisDelete = vi.fn().mockResolvedValue(undefined);

vi.mock('../../src/cache/redisClient.js', () => ({
  RedisStore: vi.fn().mockImplementation(function(this: any) {
    this.get = mockRedisGet;
    this.set = mockRedisSet;
    this.delete = mockRedisDelete;
  }),
  getRedisClient: vi.fn().mockReturnValue({
    get: mockRedisGet,
    set: mockRedisSet,
  }),
}));

// Import after mocking
const { getCachedMerchantPlan, setCachedMerchantPlan } = await import('../../src/webhooks/billingWebhook.js');

describe('BillingWebhook', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getCachedMerchantPlan', () => {
    it('should return "free" when no cached plan exists', async () => {
      mockRedisGet.mockResolvedValueOnce(null);
      const plan = await getCachedMerchantPlan('test-store.myshopify.com');
      expect(plan).toBe('free');
    });

    it('should return cached plan when status is ACTIVE', async () => {
      mockRedisGet.mockResolvedValueOnce({
        planSlug: 'growth',
        planName: 'Agentic Commerce Growth',
        status: 'ACTIVE',
        updatedAt: new Date().toISOString(),
        shopifySubscriptionId: 'gid://shopify/AppSubscription/123',
      });
      const plan = await getCachedMerchantPlan('test-store.myshopify.com');
      expect(plan).toBe('growth');
    });

    it('should return "free" when cached plan status is CANCELLED', async () => {
      mockRedisGet.mockResolvedValueOnce({
        planSlug: 'growth',
        planName: 'Agentic Commerce Growth',
        status: 'CANCELLED',
        updatedAt: new Date().toISOString(),
        shopifySubscriptionId: 'gid://shopify/AppSubscription/123',
      });
      const plan = await getCachedMerchantPlan('test-store.myshopify.com');
      expect(plan).toBe('free');
    });

    it('should return "free" when cached plan status is FROZEN', async () => {
      mockRedisGet.mockResolvedValueOnce({
        planSlug: 'growth',
        planName: 'Agentic Commerce Growth',
        status: 'FROZEN',
        updatedAt: new Date().toISOString(),
        shopifySubscriptionId: 'gid://shopify/AppSubscription/123',
      });
      const plan = await getCachedMerchantPlan('test-store.myshopify.com');
      expect(plan).toBe('free');
    });

    it('should return "free" when cached plan status is DECLINED', async () => {
      mockRedisGet.mockResolvedValueOnce({
        planSlug: 'starter',
        planName: 'Agentic Commerce Starter',
        status: 'DECLINED',
        updatedAt: new Date().toISOString(),
        shopifySubscriptionId: 'gid://shopify/AppSubscription/123',
      });
      const plan = await getCachedMerchantPlan('test-store.myshopify.com');
      expect(plan).toBe('free');
    });

    it('should return "free" when cached plan status is EXPIRED', async () => {
      mockRedisGet.mockResolvedValueOnce({
        planSlug: 'enterprise',
        planName: 'Agentic Commerce Enterprise',
        status: 'EXPIRED',
        updatedAt: new Date().toISOString(),
        shopifySubscriptionId: 'gid://shopify/AppSubscription/123',
      });
      const plan = await getCachedMerchantPlan('test-store.myshopify.com');
      expect(plan).toBe('free');
    });

    it('should return "free" on Redis error', async () => {
      mockRedisGet.mockRejectedValueOnce(new Error('Redis connection failed'));
      const plan = await getCachedMerchantPlan('test-store.myshopify.com');
      expect(plan).toBe('free');
    });
  });

  describe('setCachedMerchantPlan', () => {
    it('should store plan in Redis', async () => {
      await setCachedMerchantPlan('test-store.myshopify.com', {
        planSlug: 'enterprise',
        planName: 'Agentic Commerce Enterprise',
        status: 'ACTIVE',
        updatedAt: new Date().toISOString(),
        shopifySubscriptionId: 'gid://shopify/AppSubscription/456',
      });

      expect(mockRedisSet).toHaveBeenCalledTimes(1);
      expect(mockRedisSet).toHaveBeenCalledWith(
        'test-store.myshopify.com',
        expect.objectContaining({ planSlug: 'enterprise' })
      );
    });

    it('should not throw on Redis error', async () => {
      mockRedisSet.mockRejectedValueOnce(new Error('Redis write failed'));
      await expect(
        setCachedMerchantPlan('test-store.myshopify.com', {
          planSlug: 'starter',
          planName: 'Agentic Commerce Starter',
          status: 'ACTIVE',
          updatedAt: new Date().toISOString(),
          shopifySubscriptionId: 'gid://shopify/AppSubscription/789',
        })
      ).resolves.toBeUndefined();
    });
  });
});
