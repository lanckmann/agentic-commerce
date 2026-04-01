/**
 * Tests unitaires pour la cohérence des features par plan
 *
 * Vérifie que les plans respectent la hiérarchie attendue :
 * Free < Starter < Growth < Enterprise
 * @vitest-environment node
 */

import { PLANS, getPlan, getPlanByName } from '../../src/billing/hybridBillingService.js';
import type { PlanSlug } from '../../src/billing/hybridBillingService.js';

describe('Plan Feature Hierarchy', () => {
  const slugs: PlanSlug[] = ['free', 'starter', 'growth', 'enterprise'];

  describe('Pricing is strictly ascending', () => {
    it('should increase price with each tier', () => {
      for (let i = 1; i < slugs.length; i++) {
        const prev = PLANS[slugs[i - 1]];
        const curr = PLANS[slugs[i]];
        expect(curr.amount).toBeGreaterThan(prev.amount);
      }
    });
  });

  describe('Order limits are non-decreasing', () => {
    it('free < starter < growth (enterprise is unlimited)', () => {
      expect(PLANS.free.maxAiOrders).toBeLessThan(PLANS.starter.maxAiOrders!);
      expect(PLANS.starter.maxAiOrders).toBeLessThan(PLANS.growth.maxAiOrders!);
      expect(PLANS.enterprise.maxAiOrders).toBeNull(); // unlimited
    });
  });

  describe('Product limits are non-decreasing', () => {
    it('free < starter < growth < enterprise', () => {
      expect(PLANS.free.maxProducts).toBeLessThan(PLANS.starter.maxProducts);
      expect(PLANS.starter.maxProducts).toBeLessThan(PLANS.growth.maxProducts);
      expect(PLANS.growth.maxProducts).toBeLessThan(PLANS.enterprise.maxProducts);
    });
  });

  describe('A2A messaging availability', () => {
    it('should be disabled on Free and Starter', () => {
      expect(PLANS.free.a2aEnabled).toBe(false);
      expect(PLANS.starter.a2aEnabled).toBe(false);
    });

    it('should be enabled on Growth and Enterprise', () => {
      expect(PLANS.growth.a2aEnabled).toBe(true);
      expect(PLANS.enterprise.a2aEnabled).toBe(true);
    });
  });

  describe('Advanced analytics availability', () => {
    it('should be disabled on Free and Starter', () => {
      expect(PLANS.free.advancedAnalytics).toBe(false);
      expect(PLANS.starter.advancedAnalytics).toBe(false);
    });

    it('should be enabled on Growth and Enterprise', () => {
      expect(PLANS.growth.advancedAnalytics).toBe(true);
      expect(PLANS.enterprise.advancedAnalytics).toBe(true);
    });
  });

  describe('Priority support', () => {
    it('should only be available on Enterprise', () => {
      expect(PLANS.free.prioritySupport).toBe(false);
      expect(PLANS.starter.prioritySupport).toBe(false);
      expect(PLANS.growth.prioritySupport).toBe(false);
      expect(PLANS.enterprise.prioritySupport).toBe(true);
    });
  });
});

describe('getPlan helper', () => {
  it('should return correct plan for each slug', () => {
    expect(getPlan('free').name).toBe('Agentic Commerce Free');
    expect(getPlan('starter').name).toBe('Agentic Commerce Starter');
    expect(getPlan('growth').name).toBe('Agentic Commerce Growth');
    expect(getPlan('enterprise').name).toBe('Agentic Commerce Enterprise');
  });

  it('should return plan with correct slug', () => {
    expect(getPlan('starter').slug).toBe('starter');
  });
});

describe('getPlanByName helper', () => {
  it('should find plan by exact name', () => {
    const plan = getPlanByName('Agentic Commerce Growth');
    expect(plan).toBeDefined();
    expect(plan!.slug).toBe('growth');
    expect(plan!.amount).toBe(23.99);
  });

  it('should return undefined for unknown name', () => {
    const plan = getPlanByName('Nonexistent Plan');
    expect(plan).toBeUndefined();
  });

  it('should be case-sensitive', () => {
    const plan = getPlanByName('agentic commerce free');
    expect(plan).toBeUndefined();
  });
});

describe('Plan currency consistency', () => {
  it('all plans should use USD', () => {
    for (const slug of Object.keys(PLANS) as PlanSlug[]) {
      expect(PLANS[slug].currencyCode).toBe('USD');
    }
  });

  it('all plans should use EVERY_30_DAYS interval', () => {
    for (const slug of Object.keys(PLANS) as PlanSlug[]) {
      expect(PLANS[slug].interval).toBe('EVERY_30_DAYS');
    }
  });
});

describe('Plan usageTerms', () => {
  it('every plan should have non-empty usageTerms', () => {
    for (const slug of Object.keys(PLANS) as PlanSlug[]) {
      expect(PLANS[slug].usageTerms.length).toBeGreaterThan(0);
    }
  });

  it('usageTerms should NOT mention Stripe', () => {
    for (const slug of Object.keys(PLANS) as PlanSlug[]) {
      expect(PLANS[slug].usageTerms.toLowerCase()).not.toContain('stripe');
    }
  });
});
