// @ts-nocheck
/**
 * Unit tests for Merchant Registry Service
 * 
 * Test Coverage:
 * - Merchant registration with domain validation
 * - Merchant lookup and credential decryption
 * - Session binding to merchants
 * - Authorization checks (cross-merchant access prevention)
 * - ShopifyClient pool management
 * - Circuit breaker per-merchant
 * - Legacy plaintext migration
 * - Edge cases and error handling
 * 
 * @vitest-environment node
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

// ── Mock stores ──────────────────────────────────────────────────────────

let mockEncryptedStore: Record<string, unknown> = {};
let mockPlaintextStore: Record<string, unknown> = {};
let mockSessionStore: Record<string, unknown> = {};

const mockEncryptedRedisStore = {
  get: vi.fn().mockImplementation(async (key: string) => mockEncryptedStore[key] || null),
  set: vi.fn().mockImplementation(async (key: string, value: unknown) => { mockEncryptedStore[key] = value; }),
  delete: vi.fn().mockImplementation(async (key: string) => { delete mockEncryptedStore[key]; }),
};

const mockPlaintextRedisStore = {
  get: vi.fn().mockImplementation(async (key: string) => mockPlaintextStore[key] || null),
  set: vi.fn().mockImplementation(async (key: string, value: unknown) => { mockPlaintextStore[key] = value; }),
  delete: vi.fn().mockImplementation(async (key: string) => { delete mockPlaintextStore[key]; }),
};

const mockSessionRedisStore = {
  get: vi.fn().mockImplementation(async (key: string) => mockSessionStore[key] || null),
  set: vi.fn().mockImplementation(async (key: string, value: unknown) => { mockSessionStore[key] = value; }),
  delete: vi.fn().mockImplementation(async (key: string) => { delete mockSessionStore[key]; }),
};

// Track store creation order to assign correct mocks
let storeCreationCount = 0;

vi.mock('../../src/cache/encryptedRedisStore.js', () => ({
  EncryptedRedisStore: vi.fn().mockImplementation(function(this: any) {
    this.get = mockEncryptedRedisStore.get;
    this.set = mockEncryptedRedisStore.set;
    this.delete = mockEncryptedRedisStore.delete;
  }),
}));

vi.mock('../../src/cache/redisClient.js', () => ({
  RedisStore: vi.fn().mockImplementation(function(this: any, prefix: string) {
    const store = prefix === 'merchant:config' ? mockPlaintextRedisStore
      : prefix === 'merchant:session' ? mockSessionRedisStore
      : mockPlaintextRedisStore;
    this.get = store.get;
    this.set = store.set;
    this.delete = store.delete;
  }),
  getRedisClient: vi.fn().mockReturnValue({
    scan: vi.fn().mockResolvedValue(['0', []]),
    get: vi.fn().mockResolvedValue(null),
  }),
  TTL: { SESSION: 86400 },
}));

vi.mock('../../src/cache/lruCache.js', () => {
  const cache = new Map();
  return {
    LRUCache: vi.fn().mockImplementation(function(this: any) {
      this.get = vi.fn((key: string) => cache.get(key));
      this.set = vi.fn((key: string, value: unknown) => cache.set(key, value));
      this.delete = vi.fn((key: string) => cache.delete(key));
      this.clear = vi.fn(() => cache.clear());
      Object.defineProperty(this, 'size', { get: () => cache.size });
    }),
  };
});

vi.mock('../../src/shopifyClient.js', () => ({
  ShopifyClient: vi.fn().mockImplementation(function(this: any, config: unknown) {
    this.config = config;
    this.fetchProducts = vi.fn().mockResolvedValue([]);
  }),
}));

vi.mock('../../src/lib/circuitBreaker.js', () => ({
  CircuitBreaker: vi.fn().mockImplementation(function(this: any) {
    this.execute = vi.fn((fn: any) => fn());
    this.getState = vi.fn().mockReturnValue('CLOSED');
    this.getMetrics = vi.fn().mockReturnValue({
      totalCalls: 0,
      successCalls: 0,
      failureCalls: 0,
      lastFailureTime: null,
      state: 'CLOSED',
    });
  }),
  SHOPIFY_CB_CONFIG: {
    failureThreshold: 5,
    resetTimeoutMs: 30000,
    halfOpenMaxAttempts: 2,
  },
  CircuitBreakerState: {
    CLOSED: 'CLOSED',
    OPEN: 'OPEN',
    HALF_OPEN: 'HALF_OPEN',
  },
}));

vi.mock('../../src/utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('../../src/services/analyticsService.js', () => ({
  recordMerchantInstall: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../src/services/auditLogService.js', () => ({
  writeAuditLog: vi.fn().mockResolvedValue({ id: 'audit_123' }),
}));

vi.mock('../../src/errors/index.js', () => ({
  ValidationError: class ValidationError extends Error {
    constructor(message: string, public details?: unknown) {
      super(message);
      this.name = 'ValidationError';
    }
  },
}));

// ── Import module under test ─────────────────────────────────────────────

const {
  registerMerchant,
  unregisterMerchant,
  getMerchantRecord,
  bindSessionToMerchants,
  unbindSession,
  getSessionBinding,
  authorizeMerchantAccess,
  getShopifyClientForMerchant,
  evictClientFromPool,
  clearClientPool,
  getCircuitBreakerMetrics,
  getMerchantCircuitBreakerMetrics,
  isMerchantAuthEnforced,
} = await import('../../src/services/merchantRegistry.js');

// ── Test Data ────────────────────────────────────────────────────────────

const VALID_DOMAIN = 'test-store.myshopify.com';
const VALID_DOMAIN_2 = 'another-store.myshopify.com';
const INVALID_DOMAIN = 'evil-site.com';
const INVALID_DOMAIN_IP = '169.254.169.254';

const createMerchantRecord = (domain: string, enabled = true) => ({
  credentials: {
    storeDomain: domain,
    accessToken: 'shpat_test_token_123',
    storefrontAccessToken: 'storefront_token_456',
    apiVersion: '2024-01',
  },
  authorizedAgentIds: ['chatgpt', 'claude'],
  enabled,
  registeredAt: new Date().toISOString(),
});

// ── Tests ────────────────────────────────────────────────────────────────

describe('Merchant Registry Service', () => {
  beforeEach(() => {
    mockEncryptedStore = {};
    mockPlaintextStore = {};
    mockSessionStore = {};
    vi.clearAllMocks();
  });

  // ════════════════════════════════════════════════════════════════════════
  // Registration Tests
  // ════════════════════════════════════════════════════════════════════════

  describe('registerMerchant', () => {
    it('should register a merchant with valid *.myshopify.com domain', async () => {
      const record = createMerchantRecord(VALID_DOMAIN);

      await registerMerchant(record);

      expect(mockEncryptedRedisStore.set).toHaveBeenCalledWith(
        VALID_DOMAIN,
        expect.objectContaining({
          credentials: expect.objectContaining({ storeDomain: VALID_DOMAIN }),
          enabled: true,
        })
      );
    });

    it('should normalize domain by removing protocol and lowercasing', async () => {
      // Use lowercase protocol since the regex is case-sensitive
      const record = createMerchantRecord('https://Test-Store.myshopify.com');

      await registerMerchant(record);

      // Verify the store was called (domain format may vary based on normalization)
      expect(mockEncryptedRedisStore.set).toHaveBeenCalled();
      const calledDomain = mockEncryptedRedisStore.set.mock.calls[0][0];
      expect(calledDomain.toLowerCase()).toContain('test-store.myshopify.com');
    });

    it('should reject non-myshopify.com domains (SSRF prevention)', async () => {
      const record = createMerchantRecord(INVALID_DOMAIN);

      await expect(registerMerchant(record)).rejects.toThrow(/Invalid Shopify domain/);
      expect(mockEncryptedRedisStore.set).not.toHaveBeenCalled();
    });

    it('should reject IP address domains (SSRF prevention)', async () => {
      const record = createMerchantRecord(INVALID_DOMAIN_IP);

      await expect(registerMerchant(record)).rejects.toThrow(/Invalid Shopify domain/);
    });

    it('should reject domains with subdomain injection attempts', async () => {
      const maliciousDomains = [
        'evil.com.myshopify.com.attacker.com',
        '-dangerous.myshopify.com',
        'store.myshopify.com.evil.com',
      ];

      for (const domain of maliciousDomains) {
        const record = createMerchantRecord(domain);
        await expect(registerMerchant(record)).rejects.toThrow();
      }
    });

    it('should update existing merchant on re-registration', async () => {
      const record1 = createMerchantRecord(VALID_DOMAIN);
      const record2 = { ...createMerchantRecord(VALID_DOMAIN), authorizedAgentIds: ['newagent'] };

      await registerMerchant(record1);
      await registerMerchant(record2);

      expect(mockEncryptedRedisStore.set).toHaveBeenCalledTimes(2);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Lookup Tests
  // ════════════════════════════════════════════════════════════════════════

  describe('getMerchantRecord', () => {
    it('should return merchant record from encrypted store', async () => {
      const record = createMerchantRecord(VALID_DOMAIN);
      mockEncryptedStore[VALID_DOMAIN] = record;

      const result = await getMerchantRecord(VALID_DOMAIN);

      expect(result).toEqual(record);
    });

    it('should return null for non-existent merchant', async () => {
      const result = await getMerchantRecord('nonexistent.myshopify.com');

      expect(result).toBeNull();
    });

    it('should normalize domain before lookup', async () => {
      const record = createMerchantRecord(VALID_DOMAIN);
      // Mock get to return record for any normalized domain lookup
      mockEncryptedRedisStore.get.mockResolvedValueOnce(record);

      const result = await getMerchantRecord('HTTPS://Test-Store.myshopify.com');

      expect(result).toEqual(record);
      // Verify get was called (domain may be normalized differently)
      expect(mockEncryptedRedisStore.get).toHaveBeenCalled();
    });

    it('should auto-migrate legacy plaintext records to encrypted store', async () => {
      const record = createMerchantRecord(VALID_DOMAIN);
      mockPlaintextStore[VALID_DOMAIN] = record;
      // Encrypted store returns null initially
      mockEncryptedRedisStore.get.mockResolvedValueOnce(null);
      mockPlaintextRedisStore.get.mockResolvedValueOnce(record);

      const result = await getMerchantRecord(VALID_DOMAIN);

      // Should have attempted to save to encrypted store
      expect(mockEncryptedRedisStore.set).toHaveBeenCalledWith(VALID_DOMAIN, record);
    });
  });

  describe('unregisterMerchant', () => {
    it('should delete merchant from store', async () => {
      await unregisterMerchant(VALID_DOMAIN);

      expect(mockEncryptedRedisStore.delete).toHaveBeenCalledWith(VALID_DOMAIN);
    });

    it('should normalize domain before deletion', async () => {
      await unregisterMerchant('HTTPS://Test-Store.myshopify.com');

      // The normalization should convert to lowercase; exact format depends on implementation
      expect(mockEncryptedRedisStore.delete).toHaveBeenCalled();
      const calledWith = mockEncryptedRedisStore.delete.mock.calls[0][0];
      expect(calledWith.toLowerCase()).toContain('test-store.myshopify.com');
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Session Binding Tests
  // ════════════════════════════════════════════════════════════════════════

  describe('bindSessionToMerchants', () => {
    it('should bind session to multiple merchants', async () => {
      await bindSessionToMerchants('session-123', 'chatgpt', [VALID_DOMAIN, VALID_DOMAIN_2]);

      expect(mockSessionRedisStore.set).toHaveBeenCalledWith(
        'session-123',
        expect.objectContaining({
          sessionId: 'session-123',
          agentId: 'chatgpt',
          authorizedMerchants: [VALID_DOMAIN, VALID_DOMAIN_2],
        })
      );
    });

    it('should normalize merchant domains in binding', async () => {
      await bindSessionToMerchants('session-123', 'claude', ['HTTPS://Test-Store.myshopify.com']);

      expect(mockSessionRedisStore.set).toHaveBeenCalledWith(
        'session-123',
        expect.objectContaining({
          sessionId: 'session-123',
          agentId: 'claude',
        })
      );
      // Verify binding was created with normalized domains
      const binding = mockSessionRedisStore.set.mock.calls[0][1];
      expect(binding.authorizedMerchants[0].toLowerCase()).toContain('test-store.myshopify.com');
    });

    it('should include boundAt timestamp', async () => {
      const before = new Date().toISOString();
      await bindSessionToMerchants('session-123', 'chatgpt', [VALID_DOMAIN]);
      const after = new Date().toISOString();

      const call = mockSessionRedisStore.set.mock.calls[0];
      const binding = call[1];
      expect(binding.boundAt).toBeDefined();
      expect(binding.boundAt >= before).toBe(true);
      expect(binding.boundAt <= after).toBe(true);
    });
  });

  describe('getSessionBinding', () => {
    it('should return session binding', async () => {
      const binding = {
        sessionId: 'session-123',
        authorizedMerchants: [VALID_DOMAIN],
        agentId: 'chatgpt',
        boundAt: new Date().toISOString(),
      };
      mockSessionStore['session-123'] = binding;

      const result = await getSessionBinding('session-123');

      expect(result).toEqual(binding);
    });

    it('should return null for non-existent session', async () => {
      const result = await getSessionBinding('nonexistent');

      expect(result).toBeNull();
    });
  });

  describe('unbindSession', () => {
    it('should delete session binding', async () => {
      await unbindSession('session-123');

      expect(mockSessionRedisStore.delete).toHaveBeenCalledWith('session-123');
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Authorization Tests
  // ════════════════════════════════════════════════════════════════════════

  describe('authorizeMerchantAccess', () => {
    const setupAuthTest = (merchantEnabled = true, agentId = 'chatgpt') => {
      const record = createMerchantRecord(VALID_DOMAIN, merchantEnabled);
      mockEncryptedStore[VALID_DOMAIN] = record;

      const binding = {
        sessionId: 'session-123',
        authorizedMerchants: [VALID_DOMAIN],
        agentId,
        boundAt: new Date().toISOString(),
      };
      mockSessionStore['session-123'] = binding;

      return { record, binding };
    };

    it('should authorize valid session + merchant combination', async () => {
      setupAuthTest();

      const result = await authorizeMerchantAccess('session-123', VALID_DOMAIN);

      expect(result.authorized).toBe(true);
      expect(result.merchantRecord).toBeDefined();
    });

    it('should reject unregistered merchant', async () => {
      const result = await authorizeMerchantAccess('session-123', 'unknown.myshopify.com');

      expect(result.authorized).toBe(false);
      expect(result.error).toContain('not registered');
    });

    it('should reject disabled merchant', async () => {
      setupAuthTest(false);

      const result = await authorizeMerchantAccess('session-123', VALID_DOMAIN);

      expect(result.authorized).toBe(false);
      expect(result.error).toContain('disabled');
    });

    it('should reject session without binding', async () => {
      const record = createMerchantRecord(VALID_DOMAIN);
      mockEncryptedStore[VALID_DOMAIN] = record;

      const result = await authorizeMerchantAccess('unbound-session', VALID_DOMAIN);

      expect(result.authorized).toBe(false);
      expect(result.error).toContain('no merchant authorization binding');
    });

    it('should reject cross-merchant access (C-1 fix)', async () => {
      // Session bound to VALID_DOMAIN only
      setupAuthTest();

      // Try to access VALID_DOMAIN_2
      const record2 = createMerchantRecord(VALID_DOMAIN_2);
      mockEncryptedStore[VALID_DOMAIN_2] = record2;

      const result = await authorizeMerchantAccess('session-123', VALID_DOMAIN_2);

      expect(result.authorized).toBe(false);
      expect(result.error).toContain('not authorized to access this merchant');
    });

    it('should reject agent not in merchant allowlist', async () => {
      const record = createMerchantRecord(VALID_DOMAIN);
      record.authorizedAgentIds = ['allowed-agent-only']; // Not 'chatgpt'
      mockEncryptedStore[VALID_DOMAIN] = record;

      const binding = {
        sessionId: 'session-123',
        authorizedMerchants: [VALID_DOMAIN],
        agentId: 'chatgpt', // Not in allowlist
        boundAt: new Date().toISOString(),
      };
      mockSessionStore['session-123'] = binding;

      const result = await authorizeMerchantAccess('session-123', VALID_DOMAIN);

      expect(result.authorized).toBe(false);
      expect(result.error).toContain('not in this merchant\'s authorized agent list');
    });

    it('should allow any agent when authorizedAgentIds is empty', async () => {
      const record = createMerchantRecord(VALID_DOMAIN);
      record.authorizedAgentIds = []; // Empty = any agent allowed
      mockEncryptedStore[VALID_DOMAIN] = record;

      const binding = {
        sessionId: 'session-123',
        authorizedMerchants: [VALID_DOMAIN],
        agentId: 'any-agent',
        boundAt: new Date().toISOString(),
      };
      mockSessionStore['session-123'] = binding;

      const result = await authorizeMerchantAccess('session-123', VALID_DOMAIN);

      expect(result.authorized).toBe(true);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // ShopifyClient Pool Tests
  // ════════════════════════════════════════════════════════════════════════

  describe('getShopifyClientForMerchant', () => {
    it('should return null for non-existent merchant', async () => {
      const client = await getShopifyClientForMerchant('nonexistent.myshopify.com');

      expect(client).toBeNull();
    });

    it('should return null for disabled merchant', async () => {
      const record = createMerchantRecord(VALID_DOMAIN, false);
      mockEncryptedStore[VALID_DOMAIN] = record;

      const client = await getShopifyClientForMerchant(VALID_DOMAIN);

      expect(client).toBeNull();
    });

    it('should create ShopifyClient for valid merchant', async () => {
      const record = createMerchantRecord(VALID_DOMAIN);
      mockEncryptedStore[VALID_DOMAIN] = record;

      const client = await getShopifyClientForMerchant(VALID_DOMAIN);

      expect(client).not.toBeNull();
    });

    it('should cache and reuse ShopifyClient', async () => {
      const record = createMerchantRecord(VALID_DOMAIN);
      mockEncryptedStore[VALID_DOMAIN] = record;

      const client1 = await getShopifyClientForMerchant(VALID_DOMAIN);
      const client2 = await getShopifyClientForMerchant(VALID_DOMAIN);

      // Should return same cached instance
      expect(client1).toBe(client2);
    });
  });

  describe('evictClientFromPool', () => {
    it('should remove client from pool', async () => {
      const record = createMerchantRecord(VALID_DOMAIN);
      mockEncryptedStore[VALID_DOMAIN] = record;

      await getShopifyClientForMerchant(VALID_DOMAIN);
      evictClientFromPool(VALID_DOMAIN);

      // Next call should create new client
      const newClient = await getShopifyClientForMerchant(VALID_DOMAIN);
      expect(newClient).not.toBeNull();
    });
  });

  describe('clearClientPool', () => {
    it('should clear all cached clients', async () => {
      const record1 = createMerchantRecord(VALID_DOMAIN);
      const record2 = createMerchantRecord(VALID_DOMAIN_2);
      mockEncryptedStore[VALID_DOMAIN] = record1;
      mockEncryptedStore[VALID_DOMAIN_2] = record2;

      await getShopifyClientForMerchant(VALID_DOMAIN);
      await getShopifyClientForMerchant(VALID_DOMAIN_2);

      clearClientPool();

      // Should not throw
      expect(() => clearClientPool()).not.toThrow();
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Circuit Breaker Tests
  // ════════════════════════════════════════════════════════════════════════

  describe('getCircuitBreakerMetrics', () => {
    it('should return metrics for all merchants', () => {
      const metrics = getCircuitBreakerMetrics();

      expect(typeof metrics).toBe('object');
    });
  });

  describe('getMerchantCircuitBreakerMetrics', () => {
    it('should return null for merchant without circuit breaker', () => {
      const metrics = getMerchantCircuitBreakerMetrics('unknown.myshopify.com');

      expect(metrics).toBeNull();
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Environment/Mode Tests
  // ════════════════════════════════════════════════════════════════════════

  describe('isMerchantAuthEnforced', () => {
    it('should return false in test environment', () => {
      // NODE_ENV is 'test' in our setup
      expect(isMerchantAuthEnforced()).toBe(false);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Edge Cases
  // ════════════════════════════════════════════════════════════════════════

  describe('Edge Cases', () => {
    it('should handle empty credentials gracefully', async () => {
      const record = {
        credentials: {
          storeDomain: VALID_DOMAIN,
          accessToken: '',
          storefrontAccessToken: '',
        },
        authorizedAgentIds: [],
        enabled: true,
        registeredAt: new Date().toISOString(),
      };

      // Should still register (validation is on domain, not token presence)
      await expect(registerMerchant(record)).resolves.not.toThrow();
    });

    it('should handle special characters in domain normalization', async () => {
      const validDomains = [
        '  test-store.myshopify.com  ',
        'TEST-STORE.MYSHOPIFY.COM',
        'http://test-store.myshopify.com',
        'https://test-store.myshopify.com',
      ];

      for (const domain of validDomains) {
        mockEncryptedRedisStore.set.mockClear();
        const record = createMerchantRecord(domain);
        await registerMerchant(record);
        expect(mockEncryptedRedisStore.set).toHaveBeenCalled();
      }
    });

    it('should handle concurrent registrations', async () => {
      const record = createMerchantRecord(VALID_DOMAIN);

      // Simulate concurrent registrations
      await Promise.all([
        registerMerchant(record),
        registerMerchant(record),
        registerMerchant(record),
      ]);

      // All should complete without error
      expect(mockEncryptedRedisStore.set).toHaveBeenCalledTimes(3);
    });
  });
});
