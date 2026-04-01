/**
 * Tests unitaires pour le système de feature flags
 * @vitest-environment node
 */

import { isFeatureEnabled, getFeatureFlags, requireFeature, FeatureDisabledError } from '../../src/lib/featureFlags.js';

describe('FeatureFlags', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('isFeatureEnabled', () => {
    it('should return true for features that default to enabled', () => {
      expect(isFeatureEnabled('subscriptions')).toBe(true);
      expect(isFeatureEnabled('a2a_messaging')).toBe(true);
      expect(isFeatureEnabled('semantic_engine')).toBe(true);
    });

    it('should return false for features that default to disabled', () => {
      expect(isFeatureEnabled('page_api_keys')).toBe(false);
    });

    it('should respect env var override to disable', () => {
      process.env.ENABLE_A2A_MESSAGING = 'false';
      expect(isFeatureEnabled('a2a_messaging')).toBe(false);
    });

    it('should respect env var override to enable', () => {
      process.env.ENABLE_PAGE_API_KEYS = 'true';
      expect(isFeatureEnabled('page_api_keys')).toBe(true);
    });

    it('should accept "1" as truthy env value', () => {
      process.env.ENABLE_PAGE_API_KEYS = '1';
      expect(isFeatureEnabled('page_api_keys')).toBe(true);
    });

    it('should return false for unknown feature keys', () => {
      expect(isFeatureEnabled('nonexistent_feature' as any)).toBe(false);
    });

    it('should check plan-level gating for a2a_messaging', () => {
      // Growth plan has a2aEnabled = true
      expect(isFeatureEnabled('a2a_messaging', 'growth')).toBe(true);
      // Free plan has a2aEnabled = false
      expect(isFeatureEnabled('a2a_messaging', 'free')).toBe(false);
    });

    it('should check plan-level gating for advanced_analytics', () => {
      expect(isFeatureEnabled('advanced_analytics', 'enterprise')).toBe(true);
      expect(isFeatureEnabled('advanced_analytics', 'starter')).toBe(false);
    });

    it('should check plan-level gating for priority_support', () => {
      expect(isFeatureEnabled('priority_support', 'enterprise')).toBe(true);
      expect(isFeatureEnabled('priority_support', 'free')).toBe(false);
    });

    it('should return true when no planSlug is provided for plan-gated features', () => {
      // Without a plan slug, plan-level check is skipped
      expect(isFeatureEnabled('a2a_messaging')).toBe(true);
    });

    it('should enforce env var kill switch even if plan allows', () => {
      process.env.ENABLE_A2A_MESSAGING = 'false';
      expect(isFeatureEnabled('a2a_messaging', 'enterprise')).toBe(false);
    });
  });

  describe('getFeatureFlags', () => {
    it('should return all feature flags', () => {
      const flags = getFeatureFlags();
      expect(Object.keys(flags)).toContain('subscriptions');
      expect(Object.keys(flags)).toContain('a2a_messaging');
      expect(Object.keys(flags)).toContain('advanced_analytics');
      expect(Object.keys(flags)).toContain('semantic_engine');
      expect(Object.keys(flags)).toContain('priority_support');
      expect(Object.keys(flags)).toContain('page_api_keys');
    });

    it('should include description and planGated for each flag', () => {
      const flags = getFeatureFlags();
      for (const [key, flag] of Object.entries(flags)) {
        expect(flag).toHaveProperty('enabled');
        expect(flag).toHaveProperty('description');
        expect(flag).toHaveProperty('planGated');
        expect(typeof flag.enabled).toBe('boolean');
        expect(typeof flag.description).toBe('string');
      }
    });

    it('should reflect plan-specific gating', () => {
      const freeFlags = getFeatureFlags('free');
      expect(freeFlags.a2a_messaging.enabled).toBe(false);
      expect(freeFlags.priority_support.enabled).toBe(false);

      const enterpriseFlags = getFeatureFlags('enterprise');
      expect(enterpriseFlags.a2a_messaging.enabled).toBe(true);
      expect(enterpriseFlags.priority_support.enabled).toBe(true);
    });
  });

  describe('requireFeature', () => {
    it('should not throw for enabled features', () => {
      expect(() => requireFeature('subscriptions')).not.toThrow();
    });

    it('should throw FeatureDisabledError for disabled features', () => {
      expect(() => requireFeature('page_api_keys')).toThrow(FeatureDisabledError);
    });

    it('should throw with plan upgrade message for plan-gated features', () => {
      try {
        requireFeature('a2a_messaging', 'free');
        fail('Expected FeatureDisabledError');
      } catch (err) {
        expect(err).toBeInstanceOf(FeatureDisabledError);
        expect((err as FeatureDisabledError).message).toContain('free plan');
        expect((err as FeatureDisabledError).feature).toBe('a2a_messaging');
        expect((err as FeatureDisabledError).statusCode).toBe(403);
      }
    });
  });
});
