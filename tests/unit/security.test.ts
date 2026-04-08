/**
 * Tests for src/lib/security.ts — Security Utilities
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

import {
  encryptPII,
  decryptPII,
  computeAuditHmac,
  verifyAuditHmac,
  sanitizeCSVField,
  validateWebhookUrl,
  fetchWithTimeout,
  generateOAuthState,
  validateOAuthState,
  hashApiKey,
  verifyApiKeyHash,
} from "../../src/lib/security.js";

// ─── PII Encryption (AES-256-GCM) ──────────────────────────────

describe("PII Encryption", () => {
  beforeAll(() => {
    process.env.PII_ENCRYPTION_KEY = "test-encryption-secret-for-unit-tests-only";
  });

  afterAll(() => {
    delete process.env.PII_ENCRYPTION_KEY;
  });

  test("encrypts and decrypts a simple string", () => {
    const plaintext = "john@example.com";
    const encrypted = encryptPII(plaintext);

    expect(encrypted).not.toBe(plaintext);
    // New format: salt:iv:ciphertext:authTag (all base64 separated by colons)
    expect(encrypted).toMatch(/^[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/);

    const decrypted = decryptPII(encrypted);
    expect(decrypted).toBe(plaintext);
  });

  test("encrypts and decrypts JSON data", () => {
    const data = JSON.stringify({ email: "jane@test.com", name: "Jane Doe", phone: "+1234567890" });
    const encrypted = encryptPII(data);
    const decrypted = decryptPII(encrypted);
    expect(decrypted).toBe(data);
  });

  test("produces different ciphertexts for the same plaintext (random IV)", () => {
    const plaintext = "same-input";
    const enc1 = encryptPII(plaintext);
    const enc2 = encryptPII(plaintext);
    expect(enc1).not.toBe(enc2); // Different IVs
  });

  test("fails to decrypt with wrong key", () => {
    const encrypted = encryptPII("secret data");
    process.env.PII_ENCRYPTION_KEY = "different-key";
    expect(() => decryptPII(encrypted)).toThrow();
    process.env.PII_ENCRYPTION_KEY = "test-encryption-secret-for-unit-tests-only";
  });

  test("fails to decrypt tampered data", () => {
    const encrypted = encryptPII("important data");
    // New format is salt:iv:ciphertext:authTag - tamper with the authTag part
    const parts = encrypted.split(":");
    const authTag = Buffer.from(parts[3], "base64");
    authTag[authTag.length - 1] ^= 0xff; // Flip last byte of authTag
    parts[3] = authTag.toString("base64");
    const tampered = parts.join(":");
    expect(() => decryptPII(tampered)).toThrow();
  });

  test("handles empty string", () => {
    const encrypted = encryptPII("");
    const decrypted = decryptPII(encrypted);
    expect(decrypted).toBe("");
  });

  test("handles unicode characters", () => {
    const plaintext = "日本語テスト émojis: 🔐🛡️";
    const encrypted = encryptPII(plaintext);
    const decrypted = decryptPII(encrypted);
    expect(decrypted).toBe(plaintext);
  });

  test("throws when no encryption key is configured", () => {
    delete process.env.PII_ENCRYPTION_KEY;
    delete process.env.ENCRYPTION_SECRET;
    expect(() => encryptPII("test")).toThrow("PII_ENCRYPTION_KEY");
    process.env.PII_ENCRYPTION_KEY = "test-encryption-secret-for-unit-tests-only";
  });
});

// ─── Audit Log HMAC ─────────────────────────────────────────────

describe("Audit Log HMAC", () => {
  const mockEntry = {
    id: "audit_123",
    timestamp: "2026-03-28T10:00:00.000Z",
    action: "auth.login",
    merchantDomain: "test-shop.myshopify.com",
    actor: "merchant",
    success: true,
  };

  test("computes a deterministic HMAC for an entry", () => {
    const hmac1 = computeAuditHmac(mockEntry);
    const hmac2 = computeAuditHmac(mockEntry);
    expect(hmac1).toBe(hmac2);
    expect(hmac1).toMatch(/^[a-f0-9]{64}$/); // SHA-256 hex
  });

  test("produces different HMACs for different entries", () => {
    const hmac1 = computeAuditHmac(mockEntry);
    const hmac2 = computeAuditHmac({ ...mockEntry, action: "auth.failed" });
    expect(hmac1).not.toBe(hmac2);
  });

  test("verifies a valid HMAC", () => {
    const hmac = computeAuditHmac(mockEntry);
    expect(verifyAuditHmac(mockEntry, hmac)).toBe(true);
  });

  test("rejects a tampered entry", () => {
    const hmac = computeAuditHmac(mockEntry);
    const tampered = { ...mockEntry, success: false };
    expect(verifyAuditHmac(tampered, hmac)).toBe(false);
  });

  test("rejects an incorrect HMAC", () => {
    expect(verifyAuditHmac(mockEntry, "0000000000000000000000000000000000000000000000000000000000000000")).toBe(false);
  });

  test("rejects mismatched length HMAC", () => {
    expect(verifyAuditHmac(mockEntry, "short")).toBe(false);
  });
});

// ─── CSV Injection Prevention ───────────────────────────────────

describe("CSV Injection Prevention", () => {
  test("prefixes = with single quote", () => {
    expect(sanitizeCSVField("=CMD()")).toBe("'=CMD()");
  });

  test("prefixes + with single quote", () => {
    expect(sanitizeCSVField("+1234567890")).toBe("'+1234567890");
  });

  test("prefixes - with single quote", () => {
    expect(sanitizeCSVField("-value")).toBe("'-value");
  });

  test("prefixes @ with single quote", () => {
    expect(sanitizeCSVField("@SUM(A1:A10)")).toBe("'@SUM(A1:A10)");
  });

  test("strips tab and prefixes remaining dangerous char", () => {
    // M8: control characters (including tab) are now stripped before injection check
    expect(sanitizeCSVField("\t=cmd")).toBe("'=cmd");
  });

  test("leaves safe values unchanged", () => {
    expect(sanitizeCSVField("Normal text")).toBe("Normal text");
    expect(sanitizeCSVField("123.45")).toBe("123.45");
    expect(sanitizeCSVField("john@example.com")).toBe("john@example.com");
  });

  test("handles empty string", () => {
    expect(sanitizeCSVField("")).toBe("");
  });

  test("does not double-prefix", () => {
    expect(sanitizeCSVField("'already quoted")).toBe("'already quoted");
  });
});

// ─── Webhook URL Validation ─────────────────────────────────────

describe("Webhook URL Validation", () => {
  test("accepts valid HTTPS URL", () => {
    expect(validateWebhookUrl("https://api.example.com/webhooks")).toEqual({ valid: true });
  });

  test("accepts valid HTTP URL in non-production", () => {
    const origEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
    expect(validateWebhookUrl("http://api.example.com/webhooks")).toEqual({ valid: true });
    process.env.NODE_ENV = origEnv;
  });

  test("rejects HTTP in production", () => {
    const origEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    const result = validateWebhookUrl("http://api.example.com/webhooks");
    expect(result.valid).toBe(false);
    expect(result.reason).toContain("HTTPS");
    process.env.NODE_ENV = origEnv;
  });

  test("rejects localhost", () => {
    const result = validateWebhookUrl("https://localhost/webhooks");
    expect(result.valid).toBe(false);
  });

  test("rejects 127.0.0.1", () => {
    const result = validateWebhookUrl("https://127.0.0.1/webhooks");
    expect(result.valid).toBe(false);
  });

  test("rejects private IPs (10.x.x.x)", () => {
    expect(validateWebhookUrl("https://10.0.0.1/webhooks").valid).toBe(false);
  });

  test("rejects private IPs (192.168.x.x)", () => {
    expect(validateWebhookUrl("https://192.168.1.1/webhooks").valid).toBe(false);
  });

  test("rejects private IPs (172.16-31.x.x)", () => {
    expect(validateWebhookUrl("https://172.16.0.1/webhooks").valid).toBe(false);
    expect(validateWebhookUrl("https://172.31.255.255/webhooks").valid).toBe(false);
  });

  test("rejects cloud metadata IP (169.254.169.254)", () => {
    expect(validateWebhookUrl("https://169.254.169.254/latest/meta-data/").valid).toBe(false);
  });

  test("rejects metadata.google.internal", () => {
    expect(validateWebhookUrl("https://metadata.google.internal/computeMetadata/v1/").valid).toBe(false);
  });

  test("rejects blocked database ports", () => {
    expect(validateWebhookUrl("https://example.com:6379/webhooks").valid).toBe(false);
    expect(validateWebhookUrl("https://example.com:5432/webhooks").valid).toBe(false);
  });

  test("rejects invalid URL", () => {
    expect(validateWebhookUrl("not-a-url").valid).toBe(false);
  });

  test("rejects non-HTTP protocols", () => {
    expect(validateWebhookUrl("ftp://example.com/file").valid).toBe(false);
    expect(validateWebhookUrl("file:///etc/passwd").valid).toBe(false);
  });
});

// ─── OAuth State ────────────────────────────────────────────────

describe("OAuth State Validation", () => {
  test("generates a random state string", () => {
    const state1 = generateOAuthState();
    const state2 = generateOAuthState();
    expect(state1).not.toBe(state2);
    expect(state1.length).toBeGreaterThan(20);
  });

  test("validates matching state", () => {
    const state = generateOAuthState();
    expect(validateOAuthState(state, state)).toBe(true);
  });

  test("rejects mismatched state", () => {
    const state1 = generateOAuthState();
    const state2 = generateOAuthState();
    expect(validateOAuthState(state1, state2)).toBe(false);
  });

  test("rejects empty values", () => {
    expect(validateOAuthState("", "abc")).toBe(false);
    expect(validateOAuthState("abc", "")).toBe(false);
  });

  test("handles different length strings safely", () => {
    expect(validateOAuthState("short", "much-longer-string")).toBe(false);
  });
});

// ─── API Key Hashing (scrypt) ───────────────────────────────────

describe("API Key Hashing", () => {
  test("produces a salt$hash format", async () => {
    const hash = await hashApiKey("ace_testkey123");
    expect(hash).toContain("$");
    const [salt, derived] = hash.split("$");
    expect(salt.length).toBe(32); // 16 bytes hex
    expect(derived.length).toBe(128); // 64 bytes hex
  });

  test("produces different hashes for the same key (random salt)", async () => {
    const hash1 = await hashApiKey("ace_samekey");
    const hash2 = await hashApiKey("ace_samekey");
    expect(hash1).not.toBe(hash2); // Different salts
  });

  test("verifies a correct key", async () => {
    const rawKey = "ace_verifytest123";
    const hash = await hashApiKey(rawKey);
    const isValid = await verifyApiKeyHash(rawKey, hash);
    expect(isValid).toBe(true);
  });

  test("rejects a wrong key", async () => {
    const hash = await hashApiKey("ace_correctkey");
    const isValid = await verifyApiKeyHash("ace_wrongkey", hash);
    expect(isValid).toBe(false);
  });

  test("rejects malformed hash", async () => {
    const isValid = await verifyApiKeyHash("ace_key", "notalid");
    expect(isValid).toBe(false);
  });

  test("rejects empty hash", async () => {
    const isValid = await verifyApiKeyHash("ace_key", "");
    expect(isValid).toBe(false);
  });
});

// ─── fetchWithTimeout ───────────────────────────────────────────

describe("fetchWithTimeout", () => {
  test("throws on timeout", async () => {
    // Mock fetch that respects AbortSignal
    const originalFetch = globalThis.fetch;
    (globalThis as any).fetch = ((_url: string, opts: any) => {
      return new Promise((_resolve, reject) => {
        if (opts?.signal) {
          opts.signal.addEventListener("abort", () => {
            const err = new DOMException("The operation was aborted.", "AbortError");
            reject(err);
          });
        }
      });
    }) as any;

    await expect(
      fetchWithTimeout("https://example.com", { timeoutMs: 100 })
    ).rejects.toThrow("timed out after 100ms");

    globalThis.fetch = originalFetch;
  }, 10_000);

  test("returns response on success", async () => {
    const mockResponse = new Response("OK", { status: 200 });
    const originalFetch = globalThis.fetch;
    (globalThis as any).fetch = (() => Promise.resolve(mockResponse)) as any;

    const response = await fetchWithTimeout("https://example.com", { timeoutMs: 5000 });
    expect(response.status).toBe(200);

    globalThis.fetch = originalFetch;
  });
});
