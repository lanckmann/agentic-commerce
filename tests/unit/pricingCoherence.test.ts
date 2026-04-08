/**
 * Pricing coherence test
 *
 * Ensures the billing service (PLANS) stays in sync with the shared
 * pricing source of truth (PLAN_CONFIGS). If this test fails, it means
 * someone changed pricing in one place but not the other.
 *
 * @vitest-environment node
 */

import { PLANS } from '../../src/billing/hybridBillingService.js';
import { PLAN_CONFIGS, PLAN_SLUGS } from '../../src/shared/pricing.js';
import type { PlanSlug } from '../../src/shared/pricing.js';

describe('Pricing coherence: shared config ↔ billing service', () => {
  it('should have the same plan slugs', () => {
    const billingKeys = Object.keys(PLANS).sort();
    const sharedKeys = [...PLAN_SLUGS].sort();
    expect(billingKeys).toEqual(sharedKeys);
  });

  for (const slug of PLAN_SLUGS) {
    describe(`Plan: ${slug}`, () => {
      it('price matches', () => {
        expect(PLANS[slug].amount).toBe(PLAN_CONFIGS[slug].price);
      });

      it('maxAiOrders matches', () => {
        expect(PLANS[slug].maxAiOrders).toBe(PLAN_CONFIGS[slug].maxAiOrders);
      });

      it('maxProducts matches', () => {
        expect(PLANS[slug].maxProducts).toBe(PLAN_CONFIGS[slug].maxProducts);
      });

      it('billing name matches', () => {
        expect(PLANS[slug].name).toBe(PLAN_CONFIGS[slug].billingName);
      });

      it('a2aEnabled matches', () => {
        expect(PLANS[slug].a2aEnabled).toBe(PLAN_CONFIGS[slug].a2aEnabled);
      });

      it('advancedAnalytics matches', () => {
        expect(PLANS[slug].advancedAnalytics).toBe(PLAN_CONFIGS[slug].advancedAnalytics);
      });

      it('prioritySupport matches', () => {
        expect(PLANS[slug].prioritySupport).toBe(PLAN_CONFIGS[slug].prioritySupport);
      });
    });
  }
});

describe('Pricing hierarchy (from shared config)', () => {
  it('prices are strictly ascending', () => {
    expect(PLAN_CONFIGS.free.price).toBe(0);
    expect(PLAN_CONFIGS.starter.price).toBe(9.99);
    expect(PLAN_CONFIGS.growth.price).toBe(23.99);
    expect(PLAN_CONFIGS.enterprise.price).toBe(99.99);
  });

  it('product limits are strictly ascending', () => {
    expect(PLAN_CONFIGS.free.maxProducts).toBe(25);
    expect(PLAN_CONFIGS.starter.maxProducts).toBe(200);
    expect(PLAN_CONFIGS.growth.maxProducts).toBe(1000);
    expect(PLAN_CONFIGS.enterprise.maxProducts).toBe(10000);
  });

  it('order limits are ascending (enterprise unlimited)', () => {
    expect(PLAN_CONFIGS.free.maxAiOrders).toBe(10);
    expect(PLAN_CONFIGS.starter.maxAiOrders).toBe(100);
    expect(PLAN_CONFIGS.growth.maxAiOrders).toBe(500);
    expect(PLAN_CONFIGS.enterprise.maxAiOrders).toBeNull();
  });
});
