/**
 * Tests unitaires pour le service de facturation Shopify Billing API
 * @vitest-environment node
 */

import { calculateMonthlyBill, formatBillingSummary, createBillingService, PLANS } from '../../src/billing/hybridBillingService.js';
import type { ShopifyOrder, PlanSlug } from '../../src/billing/hybridBillingService.js';

// Helper pour créer une commande Shopify de test
function createMockOrder(overrides: Partial<ShopifyOrder> = {}): ShopifyOrder {
  return {
    id: 'gid://shopify/Order/123',
    name: '#1001',
    createdAt: new Date().toISOString(),
    totalPriceSet: {
      shopMoney: { amount: '100.00', currencyCode: 'USD' },
    },
    subtotalPriceSet: {
      shopMoney: { amount: '90.00', currencyCode: 'USD' },
    },
    financialStatus: 'paid',
    fulfillmentStatus: 'fulfilled',
    cancelledAt: null,
    lineItems: [],
    refunds: [],
    customAttributes: [],
    ...overrides,
  };
}

describe('ShopifyBillingService', () => {
  describe('PLANS', () => {
    it('should have 4 plans defined', () => {
      expect(Object.keys(PLANS)).toHaveLength(4);
      expect(PLANS.free).toBeDefined();
      expect(PLANS.starter).toBeDefined();
      expect(PLANS.growth).toBeDefined();
      expect(PLANS.enterprise).toBeDefined();
    });

    it('should have correct pricing', () => {
      expect(PLANS.free.amount).toBe(0);
      expect(PLANS.starter.amount).toBe(9.99);
      expect(PLANS.growth.amount).toBe(23.99);
      expect(PLANS.enterprise.amount).toBe(99.99);
    });

    it('should have correct order limits', () => {
      expect(PLANS.free.maxAiOrders).toBe(10);
      expect(PLANS.starter.maxAiOrders).toBe(100);
      expect(PLANS.growth.maxAiOrders).toBe(500);
      expect(PLANS.enterprise.maxAiOrders).toBeNull(); // unlimited
    });
  });

  describe('calculateMonthlyBill', () => {
    it('should return subscription fee with no orders (free plan)', () => {
      const result = calculateMonthlyBill([], 'free');

      expect(result.subscriptionFee).toBe(0);
      expect(result.totalAiOrders).toBe(0);
      expect(result.totalAttributedRevenue).toBe(0);
      expect(result.limitReached).toBe(false);
    });

    it('should return subscription fee with no orders (starter plan)', () => {
      const result = calculateMonthlyBill([], 'starter');

      expect(result.subscriptionFee).toBe(9.99);
      expect(result.totalAiOrders).toBe(0);
    });

    it('should count AI-attributed orders', () => {
      const orders: ShopifyOrder[] = [
        createMockOrder({
          id: 'order-1',
          totalPriceSet: { shopMoney: { amount: '100.00', currencyCode: 'USD' } },
          customAttributes: [{ key: 'ai_attribution_source', value: 'ai_agent' }],
        }),
        createMockOrder({
          id: 'order-2',
          totalPriceSet: { shopMoney: { amount: '200.00', currencyCode: 'USD' } },
          customAttributes: [{ key: 'ai_attribution_source', value: 'ai_agent' }],
        }),
      ];

      const result = calculateMonthlyBill(orders, 'starter');

      expect(result.totalAiOrders).toBe(2);
      expect(result.totalAttributedRevenue).toBe(300);
      expect(result.subscriptionFee).toBe(9.99);
    });

    it('should not include non-AI orders', () => {
      const orders: ShopifyOrder[] = [
        createMockOrder({
          id: 'order-1',
          totalPriceSet: { shopMoney: { amount: '100.00', currencyCode: 'USD' } },
          customAttributes: [{ key: 'ai_attribution_source', value: 'ai_agent' }],
        }),
        createMockOrder({
          id: 'order-2',
          totalPriceSet: { shopMoney: { amount: '500.00', currencyCode: 'USD' } },
          customAttributes: [], // No AI attribution
        }),
      ];

      const result = calculateMonthlyBill(orders, 'starter');

      expect(result.totalAiOrders).toBe(1);
      expect(result.totalAttributedRevenue).toBe(100);
    });

    it('should exclude cancelled orders', () => {
      const orders: ShopifyOrder[] = [
        createMockOrder({
          id: 'order-1',
          totalPriceSet: { shopMoney: { amount: '100.00', currencyCode: 'USD' } },
          customAttributes: [{ key: 'ai_attribution_source', value: 'ai_agent' }],
          cancelledAt: new Date().toISOString(),
        }),
      ];

      const result = calculateMonthlyBill(orders, 'starter');

      expect(result.totalAiOrders).toBe(0);
      expect(result.totalAttributedRevenue).toBe(0);
      expect(result.metadata.excludedRefundedOrders).toBe(1);
    });

    it('should handle partial refunds correctly', () => {
      const orders: ShopifyOrder[] = [
        createMockOrder({
          id: 'order-1',
          totalPriceSet: { shopMoney: { amount: '100.00', currencyCode: 'USD' } },
          customAttributes: [{ key: 'ai_attribution_source', value: 'ai_agent' }],
          refunds: [
            {
              id: 'refund-1',
              createdAt: new Date().toISOString(),
              totalRefundedSet: { shopMoney: { amount: '50.00', currencyCode: 'USD' } },
            },
          ],
        }),
      ];

      const result = calculateMonthlyBill(orders, 'starter');

      expect(result.totalAttributedRevenue).toBe(50);
      expect(result.totalAiOrders).toBe(1);
    });

    it('should detect when order limit is reached (free plan)', () => {
      const orders: ShopifyOrder[] = Array.from({ length: 10 }, (_, i) =>
        createMockOrder({
          id: `order-${i}`,
          customAttributes: [{ key: 'ai_attribution_source', value: 'ai_agent' }],
        })
      );

      const result = calculateMonthlyBill(orders, 'free');

      expect(result.limitReached).toBe(true);
      expect(result.totalAiOrders).toBe(10);
    });

    it('should not limit enterprise plan', () => {
      const orders: ShopifyOrder[] = Array.from({ length: 1000 }, (_, i) =>
        createMockOrder({
          id: `order-${i}`,
          customAttributes: [{ key: 'ai_attribution_source', value: 'ai_agent' }],
        })
      );

      const result = calculateMonthlyBill(orders, 'enterprise');

      expect(result.limitReached).toBe(false);
      expect(result.totalAiOrders).toBe(1000);
    });
  });

  describe('formatBillingSummary', () => {
    it('should format billing summary correctly', () => {
      const orders: ShopifyOrder[] = [
        createMockOrder({
          totalPriceSet: { shopMoney: { amount: '100.00', currencyCode: 'USD' } },
          customAttributes: [{ key: 'ai_attribution_source', value: 'ai_agent' }],
        }),
      ];

      const bill = calculateMonthlyBill(orders, 'starter');
      const summary = formatBillingSummary(bill);

      expect(summary).toContain('Starter');
      expect(summary).toContain('9.99');
      expect(summary).toContain('100');
    });
  });

  describe('createBillingService', () => {
    it('should create billing service with default plan', () => {
      const service = createBillingService();
      expect(service).toBeDefined();
      expect(service.plan.slug).toBe('free');
    });

    it('should create billing service with specified plan', () => {
      const service = createBillingService('growth');
      expect(service.plan.slug).toBe('growth');
      expect(service.plan.amount).toBe(23.99);
    });

    it('should check limits correctly', () => {
      const service = createBillingService('free');
      expect(service.isWithinLimits(5)).toBe(true);
      expect(service.isWithinLimits(10)).toBe(false);
    });

    it('should recommend upgrade', () => {
      const service = createBillingService('starter');
      expect(service.getRecommendedUpgrade()).toBe('growth');
    });

    it('should return null upgrade for enterprise', () => {
      const service = createBillingService('enterprise');
      expect(service.getRecommendedUpgrade()).toBeNull();
    });
  });
});
