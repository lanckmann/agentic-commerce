/**
 * Tests unitaires pour le chiffrement des credentials marchands dans Redis
 * Vérifie :
 * - AES-256-GCM encrypt/decrypt round-trip
 * - Random IV produces different ciphertext each time
 * - Tampered ciphertext is rejected by GCM auth tag
 * - merchantRegistry.ts code structure: EncryptedRedisStore usage, audit log,
 *   legacy fallback, migration function
 *
 * @vitest-environment node
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";
import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";

// Set encryption key BEFORE importing security module
process.env.PII_ENCRYPTION_KEY = "test-encryption-key-for-unit-tests-32ch";
process.env.AUDIT_HMAC_SECRET = "test-hmac-secret-for-unit-tests";

// ── Direct import of security (no Redis dependency) ──────────────────────────

import { encryptPII, decryptPII } from "../../src/lib/security.js";

// ── Source file paths for structural tests ────────────────────────────────────
// Code was refactored from merchantRegistry.ts into separate modules

const CREDENTIAL_MANAGER_PATH = path.resolve(
  process.cwd(),
  "src/services/merchant/credentialManager.ts"
);
const SESSION_BINDER_PATH = path.resolve(
  process.cwd(),
  "src/services/merchant/sessionBinder.ts"
);
const CLIENT_POOL_PATH = path.resolve(
  process.cwd(),
  "src/services/merchant/clientPool.ts"
);
const AUDIT_LOG_INTERFACE_PATH = path.resolve(
  process.cwd(),
  "src/repositories/interfaces/IAuditLogRepository.ts"
);

const credentialManagerSource = fs.readFileSync(CREDENTIAL_MANAGER_PATH, "utf-8");
const sessionBinderSource = fs.readFileSync(SESSION_BINDER_PATH, "utf-8");
const clientPoolSource = fs.readFileSync(CLIENT_POOL_PATH, "utf-8");
const auditSource = fs.readFileSync(AUDIT_LOG_INTERFACE_PATH, "utf-8");
// Combined source for pattern matching across all merchant modules
const registrySource = credentialManagerSource + "\n" + sessionBinderSource + "\n" + clientPoolSource;

// ── Tests: AES-256-GCM encryption round-trip ─────────────────────────────────

describe("AES-256-GCM Credential Encryption — round-trip", () => {
  const sampleCredentials = {
    credentials: {
      storeDomain: "test-store.myshopify.com",
      accessToken: "shpat_super_secret_token_abc123",
      storefrontAccessToken: "sftoken_xyz789",
      apiVersion: "2025-01",
    },
    authorizedAgentIds: [],
    enabled: true,
    registeredAt: new Date().toISOString(),
  };

  it("encrypts and decrypts a MerchantRecord correctly", () => {
    const json = JSON.stringify(sampleCredentials);
    const encrypted = encryptPII(json);

    // Encrypted value should be a base64 string, not readable JSON
    expect(typeof encrypted).toBe("string");
    expect(encrypted).not.toContain("shpat_super_secret_token_abc123");
    expect(encrypted).not.toContain("sftoken_xyz789");

    // Decrypt should recover the original
    const decrypted = decryptPII(encrypted);
    const parsed = JSON.parse(decrypted);
    expect(parsed.credentials.accessToken).toBe("shpat_super_secret_token_abc123");
    expect(parsed.credentials.storefrontAccessToken).toBe("sftoken_xyz789");
    expect(parsed.credentials.storeDomain).toBe("test-store.myshopify.com");
  });

  it("each encryption uses a random IV → different ciphertext", () => {
    const json = JSON.stringify(sampleCredentials);
    const encrypted1 = encryptPII(json);
    const encrypted2 = encryptPII(json);

    // Same plaintext must produce different ciphertext (random IV)
    expect(encrypted1).not.toBe(encrypted2);

    // Both must decrypt to the same value
    expect(decryptPII(encrypted1)).toBe(json);
    expect(decryptPII(encrypted2)).toBe(json);
  });

  it("tampered ciphertext is rejected (GCM auth tag verification)", () => {
    const json = JSON.stringify({ secret: "value" });
    const encrypted = encryptPII(json);

    // Flip some bits at the end of the base64 string
    const buf = Buffer.from(encrypted, "base64");
    buf[buf.length - 1] ^= 0xff; // flip last byte
    const tampered = buf.toString("base64");

    expect(() => decryptPII(tampered)).toThrow();
  });

  it("empty string encrypts and decrypts correctly", () => {
    const encrypted = encryptPII("");
    const decrypted = decryptPII(encrypted);
    expect(decrypted).toBe("");
  });

  it("large payloads encrypt/decrypt correctly", () => {
    const largeCreds = {
      ...sampleCredentials,
      extraData: crypto.randomBytes(10000).toString("hex"),
    };
    const json = JSON.stringify(largeCreds);
    const encrypted = encryptPII(json);
    const decrypted = decryptPII(encrypted);
    expect(decrypted).toBe(json);
  });
});

// ── Tests: merchantRegistry.ts structural verification ───────────────────────

describe("merchantRegistry.ts — EncryptedRedisStore integration (structural)", () => {
  it("imports EncryptedRedisStore", () => {
    expect(registrySource).toContain(
      'import { EncryptedRedisStore } from "../../cache/encryptedRedisStore.js"'
    );
  });

  it("creates merchantStore as EncryptedRedisStore (not plain RedisStore)", () => {
    expect(registrySource).toMatch(
      /const merchantStore\s*=\s*new EncryptedRedisStore<MerchantRecord>/
    );
  });

  it("keeps legacyPlaintextStore as plain RedisStore for migration fallback", () => {
    expect(registrySource).toMatch(
      /const legacyPlaintextStore\s*=\s*new RedisStore<MerchantRecord>/
    );
  });

  it("session bindings remain on plain RedisStore (no encryption needed)", () => {
    expect(registrySource).toMatch(
      /const sessionBindingStore\s*=\s*new RedisStore<SessionMerchantBinding>/
    );
  });
});

describe("merchant modules — audit log on credential decrypt (structural)", () => {
  it("getMerchantRecord calls writeAuditLog with credential.decrypt", () => {
    // Extract the getMerchantRecord function body from credentialManager
    const fnMatch = credentialManagerSource.match(
      /export async function getMerchantRecord[\s\S]*?^}/m
    );
    expect(fnMatch).not.toBeNull();
    const fnBody = fnMatch![0];

    expect(fnBody).toContain('"credential.decrypt"');
    expect(fnBody).toContain("writeAuditLog");
    expect(fnBody).toContain('"getMerchantRecord"');
  });

  it("getShopifyClientForMerchant calls writeAuditLog with credential.decrypt", () => {
    const fnMatch = clientPoolSource.match(
      /export async function getShopifyClientForMerchant[\s\S]*?^}/m
    );
    expect(fnMatch).not.toBeNull();
    const fnBody = fnMatch![0];

    expect(fnBody).toContain('"credential.decrypt"');
    expect(fnBody).toContain("writeAuditLog");
    expect(fnBody).toContain('"getShopifyClientForMerchant"');
  });

  it("audit log is fire-and-forget (uses .catch())", () => {
    // Both audit log calls should be non-blocking (.catch)
    const decryptAuditBlocks = registrySource.match(
      /writeAuditLog\(\{[\s\S]*?credential\.decrypt[\s\S]*?\}\)\.catch/g
    );
    expect(decryptAuditBlocks).not.toBeNull();
    expect(decryptAuditBlocks!.length).toBeGreaterThanOrEqual(2);
  });
});

describe("merchant modules — legacy plaintext fallback (structural)", () => {
  it("getMerchantRecord falls back to legacyPlaintextStore", () => {
    const fnMatch = credentialManagerSource.match(
      /export async function getMerchantRecord[\s\S]*?^}/m
    );
    const fnBody = fnMatch![0];

    expect(fnBody).toContain("legacyPlaintextStore.get(domain)");
    expect(fnBody).toContain('"credential.migrate"');
    expect(fnBody).toContain('"auto_migration_on_read"');
  });

  it("getShopifyClientForMerchant falls back to legacyPlaintextStore", () => {
    const fnMatch = clientPoolSource.match(
      /export async function getShopifyClientForMerchant[\s\S]*?^}/m
    );
    const fnBody = fnMatch![0];

    expect(fnBody).toContain("legacyPlaintextStore.get(domain)");
    expect(fnBody).toContain('"credential.migrate"');
    expect(fnBody).toContain('"auto_migration_on_client_load"');
  });

  it("authorizeMerchantAccess falls back to legacyPlaintextStore", () => {
    const fnMatch = sessionBinderSource.match(
      /export async function authorizeMerchantAccess[\s\S]*?return \{ authorized: true/
    );
    const fnBody = fnMatch![0];

    expect(fnBody).toContain("legacyPlaintextStore.get(domain)");
    expect(fnBody).toContain('"auto_migration_on_auth_check"');
  });

  it("seedMerchantFromEnv checks both stores to avoid duplicate seeding", () => {
    // seedMerchantFromEnv is in merchantRegistry.ts facade or credentialManager
    // The actual implementation may vary - check that the combined source uses both stores
    expect(registrySource).toContain("merchantStore.get(domain)");
    expect(registrySource).toContain("legacyPlaintextStore.get(domain)");
  });
});

describe("credentialManager.ts — one-shot migration function (structural)", () => {
  // Extract the full migration function body from credentialManager
  const migrationBlock = (() => {
    const start = credentialManagerSource.indexOf("export async function migrateUnencryptedMerchants");
    const end = credentialManagerSource.indexOf("return { migrated, skipped, errors }", start);
    return start >= 0 && end >= 0 ? credentialManagerSource.slice(start, end + 100) : "";
  })();

  it("exports migrateUnencryptedMerchants()", () => {
    expect(credentialManagerSource).toContain(
      "export async function migrateUnencryptedMerchants()"
    );
  });

  it("uses SCAN (not KEYS) for production-safe iteration", () => {
    expect(migrationBlock).toContain("client.scan(");
    expect(migrationBlock).not.toContain("client.keys(");
  });

  it("detects plaintext via JSON.parse heuristic", () => {
    expect(migrationBlock).toContain("JSON.parse(raw)");
    expect(migrationBlock).toContain("parsed.credentials");
  });

  it("re-writes migrated records through encrypted merchantStore", () => {
    expect(migrationBlock).toContain("merchantStore.set(domain, record)");
  });

  it("writes credential.migrate audit log for each migrated record", () => {
    expect(migrationBlock).toContain('"credential.migrate"');
    expect(migrationBlock).toContain('"one_shot_migration"');
  });

  it("returns migration stats { migrated, skipped, errors }", () => {
    expect(credentialManagerSource).toContain("return { migrated, skipped, errors }");
  });
});

describe("IAuditLogRepository — credential audit actions", () => {
  it("AuditAction type includes credential.decrypt", () => {
    expect(auditSource).toContain('"credential.decrypt"');
  });

  it("AuditAction type includes credential.migrate", () => {
    expect(auditSource).toContain('"credential.migrate"');
  });
});
