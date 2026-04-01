/**
 * Unit tests for Developer API Service (API Key Management)
 * @vitest-environment node
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

// Mock logger first to prevent env validation issues
vi.mock('../../src/utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

let mockStore: Record<string, unknown> = {};

vi.mock('../../src/cache/redisClient.js', () => ({
  RedisStore: vi.fn().mockImplementation(function(this: any, prefix: string) {
    this.get = vi.fn().mockImplementation(async (key: string) => mockStore[`${prefix}:${key}`] || null) as any;
    this.set = vi.fn().mockImplementation(async (key: string, value: unknown) => { mockStore[`${prefix}:${key}`] = value; }) as any;
    this.delete = vi.fn().mockImplementation(async (key: string) => { delete mockStore[`${prefix}:${key}`]; }) as any;
  }),
  getRedisClient: vi.fn(),
}));

const {
  createApiKey,
  getApiKey,
  revokeApiKey,
  validateApiKey,
  hasScope,
  getDeveloperPortalStats,
} = await import('../../src/services/developerApiService.js');

const SHOP = 'test-store.myshopify.com';

describe('Developer API Service', () => {
  beforeEach(() => {
    mockStore = {};
  });

  describe('createApiKey', () => {
    it('should create a new API key with default scopes', async () => {
      const result = await createApiKey(SHOP, 'Test Key', 'For testing', []);
      expect(result.rawKey).toBeDefined();
      expect(result.rawKey.startsWith('ace_')).toBe(true);
      expect(result.key.name).toBe('Test Key');
      expect(result.key.scopes).toEqual(['catalog:read']);
      expect(result.key.revoked).toBe(false);
    });

    it('should create a key with custom scopes', async () => {
      const result = await createApiKey(SHOP, 'Full Key', 'All access', ['catalog:read', 'a2a:send', 'analytics:read']);
      expect(result.key.scopes).toContain('catalog:read');
      expect(result.key.scopes).toContain('a2a:send');
      expect(result.key.scopes).toContain('analytics:read');
    });

    it('should create a key with custom rate limit', async () => {
      const result = await createApiKey(SHOP, 'Rate Limited', '', ['catalog:read'], { rateLimitPerMinute: 30 });
      expect(result.key.rateLimitPerMinute).toBe(30);
    });

    it('should create a key with expiration', async () => {
      const result = await createApiKey(SHOP, 'Temp Key', '', ['catalog:read'], { expiresInDays: 30 });
      expect(result.key.expiresAt).toBeDefined();
    });
  });

  describe('getApiKey', () => {
    it('should retrieve a created key', async () => {
      const result = await createApiKey(SHOP, 'Test Key', '', ['catalog:read']);
      const key = await getApiKey(SHOP, result.key.id);
      expect(key).toBeDefined();
      expect(key!.name).toBe('Test Key');
    });

    it('should return null for unknown key', async () => {
      const key = await getApiKey(SHOP, 'nonexistent');
      expect(key).toBeNull();
    });
  });

  describe('revokeApiKey', () => {
    it('should revoke an existing key', async () => {
      const result = await createApiKey(SHOP, 'To Revoke', '', ['catalog:read']);
      const revoked = await revokeApiKey(SHOP, result.key.id);
      expect(revoked).toBe(true);

      const key = await getApiKey(SHOP, result.key.id);
      expect(key!.revoked).toBe(true);
      expect(key!.revokedAt).toBeDefined();
    });

    it('should return false for unknown key', async () => {
      const revoked = await revokeApiKey(SHOP, 'nonexistent');
      expect(revoked).toBe(false);
    });
  });

  describe('validateApiKey', () => {
    it('should validate a valid key', async () => {
      const result = await createApiKey(SHOP, 'Valid Key', '', ['catalog:read']);
      const validation = await validateApiKey(result.rawKey);
      expect(validation.valid).toBe(true);
      expect(validation.key).toBeDefined();
      expect(validation.key!.name).toBe('Valid Key');
    });

    it('should reject an invalid key', async () => {
      const validation = await validateApiKey('ace_invalid_key_12345');
      expect(validation.valid).toBe(false);
      expect(validation.error).toBe('Invalid API key');
    });

    it('should reject a revoked key', async () => {
      const result = await createApiKey(SHOP, 'Revoked Key', '', ['catalog:read']);
      await revokeApiKey(SHOP, result.key.id);

      const validation = await validateApiKey(result.rawKey);
      expect(validation.valid).toBe(false);
      expect(validation.error).toBe('API key has been revoked');
    });

    it('should increment totalRequests on valid use', async () => {
      const result = await createApiKey(SHOP, 'Counter Key', '', ['catalog:read']);
      await validateApiKey(result.rawKey);
      await validateApiKey(result.rawKey);

      const key = await getApiKey(SHOP, result.key.id);
      expect(key!.totalRequests).toBe(2);
    });
  });

  describe('hasScope', () => {
    it('should return true for granted scope', async () => {
      const result = await createApiKey(SHOP, 'Scoped', '', ['catalog:read', 'analytics:read']);
      expect(hasScope(result.key, 'catalog:read')).toBe(true);
      expect(hasScope(result.key, 'analytics:read')).toBe(true);
    });

    it('should return false for ungr-anted scope', async () => {
      const result = await createApiKey(SHOP, 'Limited', '', ['catalog:read']);
      expect(hasScope(result.key, 'a2a:send')).toBe(false);
    });
  });

  describe('getDeveloperPortalStats', () => {
    it('should return empty stats for new merchant', async () => {
      const stats = await getDeveloperPortalStats(SHOP);
      expect(stats.totalKeys).toBe(0);
      expect(stats.activeKeys).toBe(0);
    });

    it('should count active and revoked keys', async () => {
      const key1 = await createApiKey(SHOP, 'Key 1', '', ['catalog:read']);
      await createApiKey(SHOP, 'Key 2', '', ['catalog:read']);
      await revokeApiKey(SHOP, key1.key.id);

      const stats = await getDeveloperPortalStats(SHOP);
      expect(stats.totalKeys).toBe(2);
      expect(stats.activeKeys).toBe(1);
      expect(stats.revokedKeys).toBe(1);
    });
  });
});
