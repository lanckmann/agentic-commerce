// @ts-nocheck
/**
 * Unit tests for Rate Limiting Service (Atomic Lua Script version)
 * @vitest-environment node
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

// In-memory store simulating Redis for Lua script behavior
let mockRedisStore: Record<string, string> = {};

// Simulate the Lua rate limit script behavior
function simulateLuaRateLimit(key: string, maxRequests: number, windowMs: number, now: number): string {
  const data = mockRedisStore[key];

  if (data) {
    const entry = JSON.parse(data);
    const windowStart = entry.windowStart;

    // Window expired
    if ((now - windowStart) >= windowMs) {
      const newEntry = JSON.stringify({ count: 1, windowStart: now, windowMs, maxRequests });
      mockRedisStore[key] = newEntry;
      return JSON.stringify({ allowed: true, count: 1, windowStart: now });
    }

    // Window active
    const newCount = entry.count + 1;
    entry.count = newCount;
    mockRedisStore[key] = JSON.stringify(entry);

    if (newCount > maxRequests) {
      return JSON.stringify({ allowed: false, count: newCount, windowStart });
    }
    return JSON.stringify({ allowed: true, count: newCount, windowStart });
  }

  // No entry
  const newEntry = JSON.stringify({ count: 1, windowStart: now, windowMs, maxRequests });
  mockRedisStore[key] = newEntry;
  return JSON.stringify({ allowed: true, count: 1, windowStart: now });
}

const mockRedisClient = {
  eval: vi.fn().mockImplementation(async (_script: string, _numKeys: number, key: string, maxRequests: number, windowMs: number, now: number) => {
    return simulateLuaRateLimit(key, maxRequests, windowMs, now);
  }) as any,
};

vi.mock('../../src/cache/redisClient.js', () => ({
  RedisStore: vi.fn().mockImplementation(function(this: any, prefix: string) {
    this.get = vi.fn().mockImplementation(async (key: string) => {
      const raw = mockRedisStore[`${prefix}:${key}`];
      return raw ? JSON.parse(raw) : null;
    }) as any;
    this.set = vi.fn().mockImplementation(async (key: string, value: unknown) => {
      mockRedisStore[`${prefix}:${key}`] = JSON.stringify(value);
    }) as any;
    this.delete = vi.fn().mockImplementation(async (key: string) => {
      delete mockRedisStore[`${prefix}:${key}`];
    }) as any;
  }),
  getRedisClient: vi.fn().mockReturnValue(mockRedisClient),
}));

vi.mock('../../src/utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

const {
  checkRateLimit,
  checkMerchantRateLimit,
  checkApiKeyRateLimit,
  checkIpRateLimit,
  checkMcpRateLimit,
  getRateLimitStats,
  flushRateLimitStats,
  RATE_LIMIT_PRESETS,
} = await import('../../src/services/rateLimitService.js');

describe('Rate Limit Service', () => {
  beforeEach(() => {
    mockRedisStore = {};
    mockRedisClient.eval.mockClear();
  });

  describe('checkRateLimit (atomic Lua)', () => {
    it('should allow first request', async () => {
      const result = await checkRateLimit('user1', { windowMs: 60000, maxRequests: 10 });
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(9);
      expect(result.limit).toBe(10);
    });

    it('should decrement remaining on each request', async () => {
      await checkRateLimit('user1', { windowMs: 60000, maxRequests: 5 });
      const result = await checkRateLimit('user1', { windowMs: 60000, maxRequests: 5 });
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(3);
    });

    it('should block when limit exceeded', async () => {
      const config = { windowMs: 60000, maxRequests: 2 };
      await checkRateLimit('user1', config);
      await checkRateLimit('user1', config);
      const result = await checkRateLimit('user1', config);
      expect(result.allowed).toBe(false);
      expect(result.remaining).toBe(0);
      expect(result.retryAfterMs).toBeDefined();
      expect(result.retryAfterMs).toBeGreaterThan(0);
    });

    it('should use key prefix for isolation', async () => {
      const config1 = { windowMs: 60000, maxRequests: 2, keyPrefix: 'api' };
      const config2 = { windowMs: 60000, maxRequests: 2, keyPrefix: 'web' };

      await checkRateLimit('user1', config1);
      await checkRateLimit('user1', config1);
      const blocked = await checkRateLimit('user1', config1);
      expect(blocked.allowed).toBe(false);

      // Different prefix should still be allowed
      const allowed = await checkRateLimit('user1', config2);
      expect(allowed.allowed).toBe(true);
    });

    it('should reset after window expires', async () => {
      const config = { windowMs: 100, maxRequests: 1 };
      await checkRateLimit('user1', config);

      // Simulate window expiry by manipulating the stored entry
      const key = 'ratelimit:default:user1';
      const entry = JSON.parse(mockRedisStore[key]);
      entry.windowStart = Date.now() - 200; // Move window start to past
      mockRedisStore[key] = JSON.stringify(entry);

      const result = await checkRateLimit('user1', config);
      expect(result.allowed).toBe(true);
    });

    it('should call Redis eval with Lua script', async () => {
      await checkRateLimit('user1', { windowMs: 60000, maxRequests: 10 });
      expect(mockRedisClient.eval).toHaveBeenCalledTimes(1);
      expect(mockRedisClient.eval).toHaveBeenCalledWith(
        expect.stringContaining('redis.call'),
        1,
        expect.stringContaining('ratelimit:'),
        10,
        60000,
        expect.any(Number)
      );
    });

    it('should fall back gracefully if Redis eval fails', async () => {
      mockRedisClient.eval.mockRejectedValueOnce(new Error('Redis unavailable'));
      const result = await checkRateLimit('user1', { windowMs: 60000, maxRequests: 10 });
      expect(result.allowed).toBe(true); // Fallback: allow
      expect(result.remaining).toBe(9);
    });
  });

  describe('convenience wrappers', () => {
    it('checkMerchantRateLimit should use merchant prefix', async () => {
      const result = await checkMerchantRateLimit('test-store.myshopify.com');
      expect(result.allowed).toBe(true);
      expect(result.limit).toBe(RATE_LIMIT_PRESETS.merchant.maxRequests);
    });

    it('checkApiKeyRateLimit should use apikey prefix', async () => {
      const result = await checkApiKeyRateLimit('key-123', 30);
      expect(result.allowed).toBe(true);
      expect(result.limit).toBe(30);
    });

    it('checkIpRateLimit should use ip prefix', async () => {
      const result = await checkIpRateLimit('192.168.1.1');
      expect(result.allowed).toBe(true);
    });

    it('checkMcpRateLimit should combine merchant and agent', async () => {
      const result = await checkMcpRateLimit('test-store.myshopify.com', 'chatgpt-agent');
      expect(result.allowed).toBe(true);
      expect(result.limit).toBe(RATE_LIMIT_PRESETS.mcpTool.maxRequests);
    });
  });

  describe('RATE_LIMIT_PRESETS', () => {
    it('should have all required presets', () => {
      expect(RATE_LIMIT_PRESETS.merchant).toBeDefined();
      expect(RATE_LIMIT_PRESETS.publicApi).toBeDefined();
      expect(RATE_LIMIT_PRESETS.mcpTool).toBeDefined();
      expect(RATE_LIMIT_PRESETS.auth).toBeDefined();
      expect(RATE_LIMIT_PRESETS.webhook).toBeDefined();
      expect(RATE_LIMIT_PRESETS.a2a).toBeDefined();
    });
  });

  describe('getRateLimitStats', () => {
    it('should return stats', async () => {
      const stats = await getRateLimitStats();
      expect(typeof stats.totalChecks).toBe('number');
      expect(typeof stats.totalBlocked).toBe('number');
      expect(typeof stats.blockRate).toBe('number');
    });
  });

  describe('flushRateLimitStats', () => {
    it('should flush without error', async () => {
      await checkRateLimit('user1', { windowMs: 60000, maxRequests: 10 });
      await expect(flushRateLimitStats()).resolves.not.toThrow();
    });
  });
});
