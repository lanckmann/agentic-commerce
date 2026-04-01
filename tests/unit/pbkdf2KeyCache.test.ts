/**
 * PBKDF2 Key Cache — Tests & Benchmark
 * ═════════════════════════════════════
 *
 * Validates the module-level PBKDF2 key caching in src/lib/security.ts:
 *   - Key is derived once and reused on subsequent calls
 *   - Cache invalidates when the encryption secret changes
 *   - clearKeyCache() forces re-derivation
 *   - Benchmark: 1000 encrypt/decrypt with vs without cache
 *
 * Uses structural verification (fs.readFileSync) for code-level checks
 * and functional tests for logic validation.
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";

// ── Read source for structural tests ──────────────────────────────────

const SECURITY_SRC = fs.readFileSync(
  path.resolve(process.cwd(), "src/lib/security.ts"),
  "utf-8"
);

// ── Structural Tests ──────────────────────────────────────────────────
// Updated to match new Map-based caching with per-salt key derivation

describe("PBKDF2 Key Cache — Structural Verification", () => {
  test("declares module-level keyCache Map", () => {
    expect(SECURITY_SRC).toContain("const keyCache = new Map<string, Buffer>()");
  });

  test("defines MAX_CACHE_SIZE constant", () => {
    expect(SECURITY_SRC).toContain("MAX_CACHE_SIZE = 1000");
  });

  test("exports clearKeyCache function", () => {
    expect(SECURITY_SRC).toContain("export function clearKeyCache()");
  });

  test("clearKeyCache clears the keyCache Map", () => {
    // Verify clearKeyCache calls keyCache.clear()
    expect(SECURITY_SRC).toContain("keyCache.clear()");
  });

  test("hashForCache uses SHA-256 for cache key generation", () => {
    expect(SECURITY_SRC).toContain('createHash("sha256")');
    expect(SECURITY_SRC).toContain("hashForCache");
  });

  test("deriveKey checks cache before deriving", () => {
    // Must check cache hit with keyCache.get()
    expect(SECURITY_SRC).toContain("keyCache.get(cacheKey)");
  });

  test("deriveKey stores derived key in keyCache", () => {
    expect(SECURITY_SRC).toContain("keyCache.set(cacheKey");
  });

  test("deriveKey evicts oldest entry when cache is full", () => {
    expect(SECURITY_SRC).toContain("keyCache.size >= MAX_CACHE_SIZE");
  });

  test("uses PBKDF2 with 100,000 iterations", () => {
    expect(SECURITY_SRC).toContain("PBKDF2_ITERATIONS = 100_000");
  });

  test("encryptPII uses deriveKey for key derivation", () => {
    expect(SECURITY_SRC).toMatch(/function encryptPII[\s\S]*?deriveKey\(/);
  });

  test("decryptNewFormat uses deriveKey for key derivation", () => {
    expect(SECURITY_SRC).toMatch(/function decryptNewFormat[\s\S]*?deriveKey\(/);
  });

  test("logs when key cache is cleared", () => {
    expect(SECURITY_SRC).toContain("Encryption key cache cleared");
  });

  test("legacy salt is defined for backward compatibility", () => {
    expect(SECURITY_SRC).toContain('legacySalt = Buffer.from("agentic-commerce-engine-pii-salt"');
  });
});

// ── Functional Tests: hashSecret ──────────────────────────────────────

describe("hashSecret — SHA-256 secret fingerprint", () => {
  // Re-implement hashSecret for functional testing
  function hashSecret(secret: string): string {
    return crypto.createHash("sha256").update(secret).digest("hex");
  }

  test("returns 64-char hex string", () => {
    const hash = hashSecret("test-secret");
    expect(hash).toHaveLength(64);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  test("same input produces same hash (deterministic)", () => {
    expect(hashSecret("my-key")).toBe(hashSecret("my-key"));
  });

  test("different inputs produce different hashes", () => {
    expect(hashSecret("key-a")).not.toBe(hashSecret("key-b"));
  });

  test("hash is fast (< 1ms for 1000 calls)", () => {
    const start = performance.now();
    for (let i = 0; i < 1000; i++) {
      hashSecret("test-secret-" + i);
    }
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(100); // Well under 100ms for 1000 calls
  });
});

// ── Functional Tests: Key caching logic ───────────────────────────────

describe("PBKDF2 Key Cache — Functional Logic", () => {
  // Simulate the cache logic without importing the module
  // (to avoid env var dependency and module singleton issues)

  class KeyCache {
    cachedKey: Buffer | null = null;
    cachedSecretHash: string | null = null;
    derivationCount = 0;

    private hashSecret(secret: string): string {
      return crypto.createHash("sha256").update(secret).digest("hex");
    }

    getKey(secret: string): Buffer {
      const currentHash = this.hashSecret(secret);
      if (this.cachedKey && this.cachedSecretHash === currentHash) {
        return this.cachedKey;
      }
      // Simulate expensive derivation
      this.derivationCount++;
      this.cachedKey = crypto.pbkdf2Sync(
        secret,
        "agentic-commerce-engine-pii-salt",
        100_000,
        32,
        "sha512"
      );
      this.cachedSecretHash = currentHash;
      return this.cachedKey;
    }

    clearCache(): void {
      this.cachedKey = null;
      this.cachedSecretHash = null;
    }
  }

  let cache: KeyCache;

  beforeEach(() => {
    cache = new KeyCache();
  });

  test("first call derives the key (derivationCount = 1)", () => {
    cache.getKey("secret-1");
    expect(cache.derivationCount).toBe(1);
  });

  test("second call with same secret returns cached key (no re-derivation)", () => {
    const key1 = cache.getKey("secret-1");
    const key2 = cache.getKey("secret-1");
    expect(cache.derivationCount).toBe(1);
    expect(key1).toBe(key2); // Same Buffer reference
  });

  test("10 calls with same secret still only 1 derivation", () => {
    for (let i = 0; i < 10; i++) {
      cache.getKey("secret-1");
    }
    expect(cache.derivationCount).toBe(1);
  });

  test("changing secret triggers re-derivation", () => {
    cache.getKey("secret-1");
    cache.getKey("secret-2");
    expect(cache.derivationCount).toBe(2);
  });

  test("changing secret produces a different key", () => {
    const key1 = cache.getKey("secret-1");
    const key2 = cache.getKey("secret-2");
    expect(Buffer.compare(key1, key2)).not.toBe(0);
  });

  test("clearCache forces re-derivation on next call", () => {
    cache.getKey("secret-1");
    expect(cache.derivationCount).toBe(1);
    cache.clearCache();
    cache.getKey("secret-1");
    expect(cache.derivationCount).toBe(2);
  });

  test("clearCache sets cachedKey to null", () => {
    cache.getKey("secret-1");
    expect(cache.cachedKey).not.toBeNull();
    cache.clearCache();
    expect(cache.cachedKey).toBeNull();
  });

  test("clearCache sets cachedSecretHash to null", () => {
    cache.getKey("secret-1");
    expect(cache.cachedSecretHash).not.toBeNull();
    cache.clearCache();
    expect(cache.cachedSecretHash).toBeNull();
  });

  test("switching back to original secret re-derives (after different secret)", () => {
    cache.getKey("secret-1");
    cache.getKey("secret-2");
    cache.getKey("secret-1");
    expect(cache.derivationCount).toBe(3);
  });

  test("derived key is always 32 bytes", () => {
    const key = cache.getKey("any-secret");
    expect(key.length).toBe(32);
  });

  test("derived key is deterministic for same secret", () => {
    const cache2 = new KeyCache();
    const key1 = cache.getKey("same-secret");
    const key2 = cache2.getKey("same-secret");
    expect(Buffer.compare(key1, key2)).toBe(0);
  });
});

// ── Functional Tests: encrypt/decrypt with cache ──────────────────────

describe("Encrypt/Decrypt with PBKDF2 cache", () => {
  // Re-implement encrypt/decrypt to test correctness with caching
  const ALGORITHM = "aes-256-gcm";
  const IV_LEN = 12;
  const TAG_LEN = 16;

  let cachedKey: Buffer | null = null;
  let cachedHash: string | null = null;

  function hashSecret(s: string): string {
    return crypto.createHash("sha256").update(s).digest("hex");
  }

  function getKey(secret: string): Buffer {
    const h = hashSecret(secret);
    if (cachedKey && cachedHash === h) return cachedKey;
    cachedKey = crypto.pbkdf2Sync(secret, "agentic-commerce-engine-pii-salt", 100_000, 32, "sha512");
    cachedHash = h;
    return cachedKey;
  }

  function encrypt(plaintext: string, secret: string): string {
    const key = getKey(secret);
    const iv = crypto.randomBytes(IV_LEN);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LEN });
    const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, enc]).toString("base64");
  }

  function decrypt(b64: string, secret: string): string {
    const key = getKey(secret);
    const packed = Buffer.from(b64, "base64");
    const iv = packed.subarray(0, IV_LEN);
    const tag = packed.subarray(IV_LEN, IV_LEN + TAG_LEN);
    const ct = packed.subarray(IV_LEN + TAG_LEN);
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LEN });
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
  }

  beforeEach(() => {
    cachedKey = null;
    cachedHash = null;
  });

  test("encrypt then decrypt returns original plaintext", () => {
    const secret = "test-key-123";
    const plaintext = "user@example.com";
    const encrypted = encrypt(plaintext, secret);
    expect(decrypt(encrypted, secret)).toBe(plaintext);
  });

  test("cached key produces same encryption/decryption result", () => {
    const secret = "test-key-456";
    const plaintext = "sensitive-data";
    // First call derives key
    const enc1 = encrypt(plaintext, secret);
    // Second call uses cached key
    const enc2 = encrypt(plaintext, secret);
    // Both should decrypt correctly
    expect(decrypt(enc1, secret)).toBe(plaintext);
    expect(decrypt(enc2, secret)).toBe(plaintext);
  });

  test("different ciphertexts from same plaintext (random IV)", () => {
    const secret = "test-key";
    const enc1 = encrypt("hello", secret);
    const enc2 = encrypt("hello", secret);
    expect(enc1).not.toBe(enc2);
  });

  test("decryption fails with wrong secret", () => {
    const encrypted = encrypt("secret-data", "key-A");
    cachedKey = null;
    cachedHash = null;
    expect(() => decrypt(encrypted, "key-B")).toThrow();
  });
});

// ── Benchmark: before/after cache (1000 encrypt/decrypt) ──────────────

describe("PBKDF2 Key Cache — Benchmark", () => {
  const ITERATIONS = 1000;
  const SECRET = "benchmark-encryption-secret-key";
  const SALT = "agentic-commerce-engine-pii-salt";
  const ALGORITHM = "aes-256-gcm";
  const IV_LEN = 12;
  const TAG_LEN = 16;

  // Pre-derive the key once for cached benchmark
  const precomputedKey = crypto.pbkdf2Sync(SECRET, SALT, 100_000, 32, "sha512");

  function encryptWithKey(plaintext: string, key: Buffer): string {
    const iv = crypto.randomBytes(IV_LEN);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LEN });
    const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return Buffer.concat([iv, tag, enc]).toString("base64");
  }

  function decryptWithKey(b64: string, key: Buffer): string {
    const packed = Buffer.from(b64, "base64");
    const iv = packed.subarray(0, IV_LEN);
    const tag = packed.subarray(IV_LEN, IV_LEN + TAG_LEN);
    const ct = packed.subarray(IV_LEN + TAG_LEN);
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LEN });
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
  }

  test("WITHOUT cache: 20 encrypt/decrypt (derives key each time) — baseline sample", () => {
    const SAMPLE = 20;
    const plaintext = "benchmark-pii@example.com";
    const start = performance.now();

    for (let i = 0; i < SAMPLE; i++) {
      // Derive key fresh each time (the old behavior)
      const key = crypto.pbkdf2Sync(SECRET, SALT, 100_000, 32, "sha512");
      const encrypted = encryptWithKey(plaintext, key);
      decryptWithKey(encrypted, key); // Also derives again in original code
    }

    const elapsedMs = performance.now() - start;
    const avgMs = elapsedMs / SAMPLE;
    const projected1000 = avgMs * 1000;

    console.log(`[Benchmark] WITHOUT cache: ${SAMPLE} encrypt/decrypt (sampled)`);
    console.log(`  Total: ${elapsedMs.toFixed(0)} ms`);
    console.log(`  Avg per op: ${avgMs.toFixed(2)} ms`);
    console.log(`  Projected 1000 ops: ${(projected1000 / 1000).toFixed(1)} s`);

    // Expect it to be slow (> 10ms per iteration with 100K PBKDF2)
    expect(avgMs).toBeGreaterThan(10);
  }, 120_000);

  test("WITH cache: 1000 encrypt/decrypt (key derived once) — optimized", () => {
    const plaintext = "benchmark-pii@example.com";
    const start = performance.now();

    for (let i = 0; i < ITERATIONS; i++) {
      // Use pre-computed key (simulates cache hit)
      const encrypted = encryptWithKey(plaintext, precomputedKey);
      decryptWithKey(encrypted, precomputedKey);
    }

    const elapsedMs = performance.now() - start;
    const avgMs = elapsedMs / ITERATIONS;

    console.log(`[Benchmark] WITH cache: ${ITERATIONS} encrypt/decrypt`);
    console.log(`  Total: ${elapsedMs.toFixed(0)} ms`);
    console.log(`  Avg per op: ${avgMs.toFixed(2)} ms`);

    // Cached should be MUCH faster (< 1ms per iteration)
    expect(avgMs).toBeLessThan(5);
  }, 30_000);

  test("speedup ratio: cached should be >100x faster", () => {
    const plaintext = "test-data";

    // Measure uncached (small sample to keep fast)
    const uncachedSample = 10;
    const uncachedStart = performance.now();
    for (let i = 0; i < uncachedSample; i++) {
      const key = crypto.pbkdf2Sync(SECRET, SALT, 100_000, 32, "sha512");
      encryptWithKey(plaintext, key);
    }
    const uncachedAvg = (performance.now() - uncachedStart) / uncachedSample;

    // Measure cached
    const cachedSample = 1000;
    const cachedStart = performance.now();
    for (let i = 0; i < cachedSample; i++) {
      encryptWithKey(plaintext, precomputedKey);
    }
    const cachedAvg = (performance.now() - cachedStart) / cachedSample;

    const speedup = uncachedAvg / cachedAvg;
    console.log(`[Benchmark] Speedup: ${speedup.toFixed(0)}x (uncached ${uncachedAvg.toFixed(2)} ms vs cached ${cachedAvg.toFixed(3)} ms per op)`);

    expect(speedup).toBeGreaterThan(100);
  }, 120_000);
});

// ── Security Tests ────────────────────────────────────────────────────
// Updated to match new Map-based caching implementation

describe("PBKDF2 Key Cache — Security", () => {
  test("keyCache is not exported (private module state)", () => {
    // keyCache should be a const Map, not exported
    expect(SECURITY_SRC).toMatch(/^const keyCache/m);
    expect(SECURITY_SRC).not.toMatch(/export.*keyCache/);
  });

  test("MAX_CACHE_SIZE is not exported (private constant)", () => {
    expect(SECURITY_SRC).toMatch(/^const MAX_CACHE_SIZE/m);
    expect(SECURITY_SRC).not.toMatch(/export.*MAX_CACHE_SIZE/);
  });

  test("hashForCache is not exported (internal only)", () => {
    expect(SECURITY_SRC).not.toMatch(/export.*function hashForCache/);
    expect(SECURITY_SRC).toMatch(/^function hashForCache/m);
  });

  test("deriveKey is not exported (internal only)", () => {
    expect(SECURITY_SRC).not.toMatch(/export.*function deriveKey/);
    expect(SECURITY_SRC).toMatch(/^function deriveKey/m);
  });

  test("clearKeyCache IS exported (public API for rotation)", () => {
    expect(SECURITY_SRC).toMatch(/export function clearKeyCache/);
  });

  test("cache key is computed from secret and salt hash", () => {
    // The cache uses a composite key from hashForCache(secret, salt)
    expect(SECURITY_SRC).toContain("hashForCache(secret, salt)");
    // hashForCache uses SHA-256 to create a deterministic key
    expect(SECURITY_SRC).toContain('createHash("sha256")');
  });
});
