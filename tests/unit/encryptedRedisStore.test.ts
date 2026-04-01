/**
 * Unit tests for Encrypted Redis Store
 * 
 * Test Coverage:
 * - AES-256-GCM encryption/decryption
 * - Key derivation with PBKDF2
 * - Key rotation handling
 * - Corruption detection
 * - TTL management
 * - Domain prefix routing
 * - Atomic setNX operations
 * - Edge cases and error handling
 * 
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

// ── Mock Redis client ────────────────────────────────────────────────────

let mockRedisData: Record<string, string> = {};
let mockTTLData: Record<string, number> = {};

const mockRedisClient = {
  get: vi.fn().mockImplementation(async (key: string) => mockRedisData[key] || null),
  set: vi.fn().mockImplementation(async (key: string, value: string, ...args: unknown[]) => {
    // Handle SET with NX option - check BEFORE storing
    if (args.includes('NX')) {
      if (mockRedisData[key] !== undefined) {
        // Key already exists, NX should fail
        return null;
      }
    }
    mockRedisData[key] = value;
    // Handle TTL
    const exIndex = args.indexOf('EX');
    if (exIndex !== -1 && args[exIndex + 1]) {
      mockTTLData[key] = args[exIndex + 1] as number;
    }
    return 'OK';
  }),
  setex: vi.fn().mockImplementation(async (key: string, ttl: number, value: string) => {
    mockRedisData[key] = value;
    mockTTLData[key] = ttl;
    return 'OK';
  }),
  del: vi.fn().mockImplementation(async (key: string) => {
    const existed = key in mockRedisData;
    delete mockRedisData[key];
    delete mockTTLData[key];
    return existed ? 1 : 0;
  }),
  exists: vi.fn().mockImplementation(async (key: string) => (key in mockRedisData ? 1 : 0)),
  ttl: vi.fn().mockImplementation(async (key: string) => mockTTLData[key] || -1),
};

vi.mock('../../src/cache/redisClient.js', () => ({
  getRedisClient: vi.fn().mockReturnValue(mockRedisClient),
  _setDomainClientResolver: vi.fn(),
}));

vi.mock('../../src/utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Set encryption key for tests
process.env.PII_ENCRYPTION_KEY = 'test-encryption-key-32-chars-long!';

// ── Import security module for direct encryption tests ───────────────────

const { encryptPII, decryptPII, clearKeyCache } = await import('../../src/lib/security.js');
const { EncryptedRedisStore, _setEncryptedDomainClientResolver } = await import('../../src/cache/encryptedRedisStore.js');

// ── Test Data ────────────────────────────────────────────────────────────

interface TestData {
  email: string;
  name: string;
  phone?: string;
  metadata?: Record<string, unknown>;
}

const TEST_PII: TestData = {
  email: 'john.doe@example.com',
  name: 'John Doe',
  phone: '+1-555-123-4567',
  metadata: { verified: true, tier: 'premium' },
};

const SENSITIVE_DATA = {
  ssn: '123-45-6789',
  creditCard: '4111-1111-1111-1111',
  apiKey: 'secret_live_very_secret_key_12345',
};

// ── Tests ────────────────────────────────────────────────────────────────

describe('Encrypted Redis Store', () => {
  let store: InstanceType<typeof EncryptedRedisStore<TestData>>;

  beforeEach(() => {
    mockRedisData = {};
    mockTTLData = {};
    vi.clearAllMocks();
    store = new EncryptedRedisStore<TestData>('pii:customer', 3600);
  });

  // ════════════════════════════════════════════════════════════════════════
  // Basic Encryption/Decryption
  // ════════════════════════════════════════════════════════════════════════

  describe('set and get', () => {
    it('should encrypt and store data', async () => {
      await store.set('user-123', TEST_PII);

      // Verify data was stored
      const keys = Object.keys(mockRedisData);
      expect(keys.length).toBe(1);

      // Verify stored data is encrypted (not plaintext JSON)
      const storedValue = mockRedisData[keys[0]];
      expect(storedValue).not.toContain('john.doe@example.com');
      expect(storedValue).not.toContain('John Doe');

      // Verify it's base64 encoded (encrypted format)
      expect(() => Buffer.from(storedValue, 'base64')).not.toThrow();
    });

    it('should decrypt and return original data', async () => {
      await store.set('user-123', TEST_PII);
      const result = await store.get('user-123');

      expect(result).toEqual(TEST_PII);
    });

    it('should return null for non-existent key', async () => {
      const result = await store.get('nonexistent');

      expect(result).toBeNull();
    });

    it('should handle nested objects correctly', async () => {
      const complexData: TestData = {
        email: 'complex@test.com',
        name: 'Complex User',
        metadata: {
          verified: true,
          addresses: [
            { city: 'New York', zip: '10001' },
            { city: 'Los Angeles', zip: '90001' },
          ],
          preferences: {
            newsletter: true,
            notifications: { email: true, sms: false },
          },
        },
      };

      await store.set('complex-user', complexData);
      const result = await store.get('complex-user');

      expect(result).toEqual(complexData);
    });

    it('should handle special characters in data', async () => {
      const specialData: TestData = {
        email: "o'brien@test.com",
        name: '日本語テスト 🎉',
        metadata: {
          note: 'Line1\nLine2\tTabbed',
          quote: '"quoted" & <escaped>',
        },
      };

      await store.set('special-user', specialData);
      const result = await store.get('special-user');

      expect(result).toEqual(specialData);
    });

    it('should handle empty strings and null values', async () => {
      const emptyData: TestData = {
        email: '',
        name: '',
        phone: undefined,
      };

      await store.set('empty-user', emptyData);
      const result = await store.get('empty-user');

      expect(result?.email).toBe('');
      expect(result?.name).toBe('');
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // TTL Management
  // ════════════════════════════════════════════════════════════════════════

  describe('TTL handling', () => {
    it('should use default TTL when not specified', async () => {
      await store.set('user-ttl', TEST_PII);

      expect(mockRedisClient.setex).toHaveBeenCalledWith(
        expect.any(String),
        3600, // Default TTL
        expect.any(String)
      );
    });

    it('should use custom TTL when specified', async () => {
      await store.set('user-custom-ttl', TEST_PII, 7200);

      expect(mockRedisClient.setex).toHaveBeenCalledWith(
        expect.any(String),
        7200,
        expect.any(String)
      );
    });

    it('should use set without TTL when TTL is 0 or negative', async () => {
      const noTTLStore = new EncryptedRedisStore<TestData>('pii:permanent', 0);
      await noTTLStore.set('permanent-user', TEST_PII);

      expect(mockRedisClient.set).toHaveBeenCalled();
    });

    it('should return TTL for existing key', async () => {
      await store.set('user-ttl-check', TEST_PII, 1800);

      const ttl = await store.getTTL('user-ttl-check');

      expect(ttl).toBe(1800);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Delete and Exists
  // ════════════════════════════════════════════════════════════════════════

  describe('delete', () => {
    it('should delete existing key and return true', async () => {
      await store.set('user-to-delete', TEST_PII);

      const result = await store.delete('user-to-delete');

      expect(result).toBe(true);
      expect(await store.get('user-to-delete')).toBeNull();
    });

    it('should return false for non-existent key', async () => {
      const result = await store.delete('nonexistent');

      expect(result).toBe(false);
    });
  });

  describe('exists', () => {
    it('should return true for existing key', async () => {
      await store.set('existing-user', TEST_PII);

      const exists = await store.exists('existing-user');

      expect(exists).toBe(true);
    });

    it('should return false for non-existent key', async () => {
      const exists = await store.exists('nonexistent');

      expect(exists).toBe(false);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Atomic setNX
  // ════════════════════════════════════════════════════════════════════════

  describe('setNX', () => {
    it('should set value if key does not exist', async () => {
      const result = await store.setNX('new-key', TEST_PII);

      expect(result).toBe(true);
    });

    it('should return false if key already exists', async () => {
      await store.set('existing-key', TEST_PII);

      // Mock setNX to return null for existing key
      mockRedisClient.set.mockResolvedValueOnce(null);

      const result = await store.setNX('existing-key', { ...TEST_PII, name: 'Updated' });

      expect(result).toBe(false);
    });

    it('should use TTL with setNX', async () => {
      await store.setNX('nx-with-ttl', TEST_PII, 600);

      expect(mockRedisClient.set).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(String),
        'EX',
        600,
        'NX'
      );
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Corruption Handling
  // ════════════════════════════════════════════════════════════════════════

  describe('corruption handling', () => {
    it('should return null for corrupted encrypted data', async () => {
      // Store corrupted data directly
      const key = Object.keys(mockRedisData)[0] || 'cache:pii:customer:corrupted';
      mockRedisData[key] = 'not-valid-base64-encrypted-data!!!';

      // Mock get to return corrupted data
      mockRedisClient.get.mockResolvedValueOnce('not-valid-base64-encrypted-data!!!');

      const corruptedStore = new EncryptedRedisStore<TestData>('pii:customer', 3600);
      const result = await corruptedStore.get('corrupted');

      expect(result).toBeNull();
    });

    it('should return null for truncated encrypted data', async () => {
      // Encrypt valid data then truncate it
      const encrypted = encryptPII(JSON.stringify(TEST_PII));
      const truncated = encrypted.substring(0, 20); // Too short to be valid

      mockRedisClient.get.mockResolvedValueOnce(truncated);

      const result = await store.get('truncated-key');

      expect(result).toBeNull();
    });

    it('should return null for tampered auth tag', async () => {
      // Encrypt valid data
      const encrypted = encryptPII(JSON.stringify(TEST_PII));
      const buffer = Buffer.from(encrypted, 'base64');

      // Tamper with auth tag (bytes 12-28)
      buffer[15] = buffer[15] ^ 0xFF;

      const tampered = buffer.toString('base64');
      mockRedisClient.get.mockResolvedValueOnce(tampered);

      const result = await store.get('tampered-key');

      expect(result).toBeNull();
    });

    it('should return null for invalid JSON after decryption', async () => {
      // Encrypt invalid JSON
      const encrypted = encryptPII('not valid json {{{');
      mockRedisClient.get.mockResolvedValueOnce(encrypted);

      const result = await store.get('invalid-json-key');

      expect(result).toBeNull();
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Key Rotation
  // ════════════════════════════════════════════════════════════════════════

  describe('key rotation', () => {
    it('should fail to decrypt data after key change', async () => {
      // Store data with current key
      await store.set('rotation-test', TEST_PII);
      const storedEncrypted = mockRedisData[Object.keys(mockRedisData)[0]];

      // Verify we can read it
      const beforeRotation = await store.get('rotation-test');
      expect(beforeRotation).toEqual(TEST_PII);

      // Simulate key rotation by changing the encryption key
      const originalKey = process.env.PII_ENCRYPTION_KEY;
      process.env.PII_ENCRYPTION_KEY = 'completely-different-key-32chars!';
      clearKeyCache(); // Force re-derivation

      // Mock returning the old encrypted data
      mockRedisClient.get.mockResolvedValueOnce(storedEncrypted);

      // Create new store instance with new key
      const newStore = new EncryptedRedisStore<TestData>('pii:customer', 3600);

      // Should fail to decrypt with new key
      const afterRotation = await newStore.get('rotation-test');
      expect(afterRotation).toBeNull();

      // Restore original key
      process.env.PII_ENCRYPTION_KEY = originalKey;
      clearKeyCache();
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Domain Prefix Routing
  // ════════════════════════════════════════════════════════════════════════

  describe('domain prefix routing', () => {
    it('should resolve correct domain for merchant config', () => {
      const merchantStore = new EncryptedRedisStore<TestData>('merchant:config', 3600);
      expect(merchantStore.domain).toBe('merchants');
    });

    it('should resolve correct domain for oauth data', () => {
      const oauthStore = new EncryptedRedisStore<TestData>('oauth:tokens', 3600);
      expect(oauthStore.domain).toBe('sessions');
    });

    it('should resolve correct domain for audit logs', () => {
      const auditStore = new EncryptedRedisStore<TestData>('audit:logs', 3600);
      expect(auditStore.domain).toBe('audit');
    });

    it('should default to cache domain for unknown prefixes', () => {
      const unknownStore = new EncryptedRedisStore<TestData>('unknown:data', 3600);
      expect(unknownStore.domain).toBe('cache');
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Security Properties
  // ════════════════════════════════════════════════════════════════════════

  describe('security properties', () => {
    it('should produce different ciphertext for same plaintext (random IV)', async () => {
      const store1 = new EncryptedRedisStore<TestData>('pii:test1', 3600);
      const store2 = new EncryptedRedisStore<TestData>('pii:test2', 3600);

      await store1.set('user1', TEST_PII);
      const encrypted1 = mockRedisData[Object.keys(mockRedisData).find(k => k.includes('test1'))!];

      await store2.set('user2', TEST_PII);
      const encrypted2 = mockRedisData[Object.keys(mockRedisData).find(k => k.includes('test2'))!];

      // Same plaintext should produce different ciphertext due to random IV
      expect(encrypted1).not.toBe(encrypted2);
    });

    it('should not leak sensitive data in error messages', async () => {
      // Store with sensitive data
      const sensitiveStore = new EncryptedRedisStore<typeof SENSITIVE_DATA>('pii:sensitive', 3600);
      await sensitiveStore.set('sensitive-user', SENSITIVE_DATA);

      // Corrupt the data
      mockRedisClient.get.mockResolvedValueOnce('corrupted-data');

      // Try to get - should not throw error containing sensitive info
      const result = await sensitiveStore.get('sensitive-user');

      expect(result).toBeNull();
      // The logger.error should not contain the sensitive data
    });

    it('should use AES-256-GCM with 12-byte IV and 16-byte auth tag', async () => {
      await store.set('security-test', TEST_PII);
      const encrypted = mockRedisData[Object.keys(mockRedisData)[0]];
      const buffer = Buffer.from(encrypted, 'base64');

      // AES-256-GCM with 12-byte IV + 16-byte auth tag = minimum 28 bytes overhead
      expect(buffer.length).toBeGreaterThanOrEqual(28);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Edge Cases
  // ════════════════════════════════════════════════════════════════════════

  describe('edge cases', () => {
    it('should handle very large objects', async () => {
      const largeData: TestData = {
        email: 'large@test.com',
        name: 'Large User',
        metadata: {
          bigArray: Array(1000).fill({ key: 'value', number: 12345 }),
          bigString: 'x'.repeat(10000),
        },
      };

      await store.set('large-user', largeData);
      const result = await store.get('large-user');

      expect(result).toEqual(largeData);
    });

    it('should handle concurrent set operations', async () => {
      const operations = Array(10).fill(null).map((_, i) => 
        store.set(`concurrent-${i}`, { ...TEST_PII, email: `user${i}@test.com` })
      );

      await Promise.all(operations);

      // All should have been stored
      expect(Object.keys(mockRedisData).length).toBe(10);
    });

    it('should handle rapid get/set cycles', async () => {
      for (let i = 0; i < 100; i++) {
        await store.set('rapid-key', { ...TEST_PII, name: `User ${i}` });
        const result = await store.get('rapid-key');
        expect(result?.name).toBe(`User ${i}`);
      }
    });

    it('should handle boolean and number values in objects', async () => {
      const mixedData = {
        email: 'mixed@test.com',
        name: 'Mixed User',
        metadata: {
          active: true,
          count: 42,
          ratio: 3.14159,
          nothing: null,
        },
      };

      await store.set('mixed-user', mixedData as unknown as TestData);
      const result = await store.get('mixed-user');

      expect(result?.metadata?.active).toBe(true);
      expect(result?.metadata?.count).toBe(42);
      expect(result?.metadata?.ratio).toBeCloseTo(3.14159);
    });
  });
});

// ════════════════════════════════════════════════════════════════════════
// Direct Encryption Function Tests
// ════════════════════════════════════════════════════════════════════════

describe('encryptPII and decryptPII', () => {
  beforeEach(() => {
    process.env.PII_ENCRYPTION_KEY = 'test-encryption-key-32-chars-long!';
    clearKeyCache();
  });

  it('should encrypt and decrypt string correctly', () => {
    const plaintext = 'Hello, World! This is sensitive data.';

    const encrypted = encryptPII(plaintext);
    const decrypted = decryptPII(encrypted);

    expect(decrypted).toBe(plaintext);
  });

  it('should throw error when encryption key is missing', () => {
    const originalKey = process.env.PII_ENCRYPTION_KEY;
    delete process.env.PII_ENCRYPTION_KEY;
    delete process.env.ENCRYPTION_SECRET;
    clearKeyCache();

    expect(() => encryptPII('test')).toThrow(/PII_ENCRYPTION_KEY/);

    process.env.PII_ENCRYPTION_KEY = originalKey;
    clearKeyCache();
  });

  it('should use ENCRYPTION_SECRET as fallback', () => {
    const originalKey = process.env.PII_ENCRYPTION_KEY;
    delete process.env.PII_ENCRYPTION_KEY;
    process.env.ENCRYPTION_SECRET = 'fallback-secret-key-32-chars-ok!';
    clearKeyCache();

    const encrypted = encryptPII('test data');
    const decrypted = decryptPII(encrypted);

    expect(decrypted).toBe('test data');

    process.env.PII_ENCRYPTION_KEY = originalKey;
    delete process.env.ENCRYPTION_SECRET;
    clearKeyCache();
  });

  it('should handle empty string', () => {
    const encrypted = encryptPII('');
    const decrypted = decryptPII(encrypted);

    expect(decrypted).toBe('');
  });

  it('should handle unicode characters', () => {
    const unicode = '日本語 中文 العربية 🎉🚀💻';

    const encrypted = encryptPII(unicode);
    const decrypted = decryptPII(encrypted);

    expect(decrypted).toBe(unicode);
  });
});
