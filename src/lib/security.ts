/**
 * Security Utilities Library
 * ─────────────────────────────────────────────────────────────
 * Centralized security primitives for the Agentic Commerce Engine:
 *   - AES-256-GCM encryption for PII at rest in Redis
 *   - HMAC integrity verification for audit log entries
 *   - CSV injection prevention
 *   - URL validation for webhook partners
 *   - Fetch with timeout (AbortController)
 */

import crypto from "node:crypto";
import { logger } from "../utils/logger.js";
import { getRequiredSecret } from "./envValidator.js";

// ─── AES-256-GCM Encryption for PII ────────────────────────────────────

const ENCRYPTION_ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12; // GCM recommended IV size
const AUTH_TAG_LENGTH = 16;
const SALT_LENGTH = 32; // Random salt per encrypted value
const PBKDF2_ITERATIONS = 100_000;

// Legacy format detection (for migration)
const LEGACY_FORMAT_MIN_LENGTH = IV_LENGTH + AUTH_TAG_LENGTH + 1;

// ─── PBKDF2 Key Cache ──────────────────────────────────────────────────
// Caches derived encryption keys at module level to avoid running
// 100,000 PBKDF2 iterations on every encrypt/decrypt call.
// Keys are cached per (secret, salt) pair using a composite cache key.
// The cache is automatically invalidated when:
//   - clearKeyCache() is called (e.g. during key rotation)
//   - The process restarts (module-level state is lost)

const keyCache = new Map<string, Buffer>();
const MAX_CACHE_SIZE = 1000; // Prevent unbounded memory growth

/** Compute a fast SHA-256 hash for cache key generation. */
function hashForCache(secret: string, salt: Buffer): string {
  return crypto.createHash("sha256").update(secret).update(salt).digest("hex");
}

/**
 * Clear all cached PBKDF2-derived encryption keys.
 * Call this during key rotation to force re-derivation on next encrypt/decrypt.
 */
export function clearKeyCache(): void {
  keyCache.clear();
  logger.info("[Security] Encryption key cache cleared");
}

/**
 * Get the current encryption secret.
 * Throws if not configured.
 */
function getCurrentSecret(): string {
  const secret = process.env.PII_ENCRYPTION_KEY || process.env.ENCRYPTION_SECRET;
  if (!secret) {
    throw new Error(
      "[Security] PII_ENCRYPTION_KEY or ENCRYPTION_SECRET environment variable is required for PII encryption"
    );
  }
  return secret;
}

/**
 * Get the previous encryption secret for key rotation.
 * Returns null if not configured.
 */
function getPreviousSecret(): string | null {
  return process.env.PII_ENCRYPTION_KEY_PREVIOUS || null;
}

/**
 * Derive a 256-bit key from an encryption secret and salt.
 * Uses PBKDF2 with a per-value random salt for enhanced security.
 * Keys are cached per (secret, salt) pair to avoid repeated derivation.
 */
function deriveKey(secret: string, salt: Buffer): Buffer {
  const cacheKey = hashForCache(secret, salt);
  
  // Check cache first
  const cached = keyCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  // Evict oldest entries if cache is full (simple LRU approximation)
  if (keyCache.size >= MAX_CACHE_SIZE) {
    const firstKey = keyCache.keys().next().value;
    if (firstKey) keyCache.delete(firstKey);
  }

  // Derive key (expensive: 100K PBKDF2 iterations) and cache it
  const derivedKey = crypto.pbkdf2Sync(secret, salt, PBKDF2_ITERATIONS, 32, "sha512");
  keyCache.set(cacheKey, derivedKey);

  return derivedKey;
}

/**
 * Encrypt a string value using AES-256-GCM with per-value random salt.
 * Returns a colon-separated base64 string: salt:iv:ciphertext:authTag
 * This format provides:
 * - Unique salt per encrypted value (prevents rainbow table attacks)
 * - Clear separation of cryptographic components
 * - Easy identification of encryption format version
 */
export function encryptPII(plaintext: string): string {
  const secret = getCurrentSecret();
  const salt = crypto.randomBytes(SALT_LENGTH);
  const key = deriveKey(secret, salt);
  const iv = crypto.randomBytes(IV_LENGTH);
  
  const cipher = crypto.createCipheriv(ENCRYPTION_ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });

  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  // Format: salt:iv:ciphertext:authTag (all base64)
  return [
    salt.toString("base64"),
    iv.toString("base64"),
    encrypted.toString("base64"),
    authTag.toString("base64"),
  ].join(":");
}

/**
 * Check if encrypted data is in the new format (salt:iv:ciphertext:authTag).
 */
function isNewFormat(encrypted: string): boolean {
  return encrypted.includes(":") && encrypted.split(":").length === 4;
}

/**
 * Decrypt data in the new format: salt:iv:ciphertext:authTag
 */
function decryptNewFormat(encrypted: string, secret: string): string {
  const parts = encrypted.split(":");
  if (parts.length !== 4) {
    throw new Error("[Security] Invalid encryption format: expected salt:iv:ciphertext:authTag");
  }

  const [saltB64, ivB64, ciphertextB64, authTagB64] = parts;
  const salt = Buffer.from(saltB64, "base64");
  const iv = Buffer.from(ivB64, "base64");
  const ciphertext = Buffer.from(ciphertextB64, "base64");
  const authTag = Buffer.from(authTagB64, "base64");

  const key = deriveKey(secret, salt);

  const decipher = crypto.createDecipheriv(ENCRYPTION_ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString("utf8");
}

/**
 * Decrypt data in the legacy format: IV + AuthTag + Ciphertext (packed base64).
 * Uses a fixed salt derived from the secret for backward compatibility.
 */
function decryptLegacyFormat(encryptedBase64: string, secret: string): string {
  const packed = Buffer.from(encryptedBase64, "base64");

  if (packed.length < LEGACY_FORMAT_MIN_LENGTH) {
    throw new Error("[Security] Invalid legacy encryption format: data too short");
  }

  const iv = packed.subarray(0, IV_LENGTH);
  const authTag = packed.subarray(IV_LENGTH, IV_LENGTH + AUTH_TAG_LENGTH);
  const ciphertext = packed.subarray(IV_LENGTH + AUTH_TAG_LENGTH);

  // Legacy format used a fixed salt
  const legacySalt = Buffer.from("agentic-commerce-engine-pii-salt", "utf8");
  const key = deriveKey(secret, legacySalt);

  const decipher = crypto.createDecipheriv(ENCRYPTION_ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString("utf8");
}

/**
 * Decrypt a PII-encrypted string.
 * Supports both new format (salt:iv:ciphertext:authTag) and legacy format.
 * Implements key rotation by trying current key first, then previous key.
 */
export function decryptPII(encrypted: string): string {
  const currentSecret = getCurrentSecret();
  const previousSecret = getPreviousSecret();
  const useNewFormat = isNewFormat(encrypted);

  // Try current key first
  try {
    return useNewFormat
      ? decryptNewFormat(encrypted, currentSecret)
      : decryptLegacyFormat(encrypted, currentSecret);
  } catch (currentKeyError) {
    // If we have a previous key, try it for key rotation support
    if (previousSecret) {
      try {
        logger.debug("[Security] Decryption with current key failed, trying previous key");
        return useNewFormat
          ? decryptNewFormat(encrypted, previousSecret)
          : decryptLegacyFormat(encrypted, previousSecret);
      } catch (previousKeyError) {
        logger.error(
          { currentKeyError, previousKeyError },
          "[Security] Decryption failed with both current and previous keys"
        );
        throw new Error("[Security] Decryption failed - data may be corrupted or key mismatch");
      }
    }

    // No previous key configured, re-throw original error
    throw currentKeyError;
  }
}

/**
 * Migrate encrypted data from legacy format to new format.
 * Returns the re-encrypted value in new format, or null if already in new format.
 * Useful for batch migration scripts.
 */
export function migrateEncryptedValue(encrypted: string): string | null {
  if (isNewFormat(encrypted)) {
    return null; // Already in new format
  }

  // Decrypt with legacy/current key, re-encrypt with new format
  const plaintext = decryptPII(encrypted);
  return encryptPII(plaintext);
}

/**
 * Check if an encrypted value needs migration (is in legacy format).
 */
export function needsMigration(encrypted: string): boolean {
  return !isNewFormat(encrypted);
}

// ─── HMAC Integrity for Audit Logs ──────────────────────────────────────

/**
 * Compute HMAC-SHA256 over an audit log entry's critical fields.
 * This ensures entries cannot be tampered with after creation.
 */
export function computeAuditHmac(entry: {
  id: string;
  timestamp: string;
  action: string;
  merchantDomain: string;
  actor: string;
  success: boolean;
}): string {
  // SECURITY: Require AUDIT_HMAC_SECRET in production, allow MCP_API_KEY as fallback
  // In development only, use a deterministic fallback for local testing
  const secret = getRequiredSecret(
    "AUDIT_HMAC_SECRET",
    "MCP_API_KEY",
    "dev-audit-hmac-secret-do-not-use-in-production"
  );
  const payload = [
    entry.id,
    entry.timestamp,
    entry.action,
    entry.merchantDomain,
    entry.actor,
    String(entry.success),
  ].join("|");

  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

/**
 * Verify the HMAC of an audit log entry.
 */
export function verifyAuditHmac(
  entry: {
    id: string;
    timestamp: string;
    action: string;
    merchantDomain: string;
    actor: string;
    success: boolean;
  },
  expectedHmac: string
): boolean {
  const computed = computeAuditHmac(entry);
  try {
    return crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(expectedHmac));
  } catch {
    return false;
  }
}

// ─── CSV Injection Prevention ───────────────────────────────────────────

/**
 * Characters that can trigger formula execution in spreadsheet applications.
 * Prefixing with a single quote neutralizes them.
 */
const CSV_INJECTION_CHARS = ["=", "+", "-", "@", "\t", "\r"];

/**
 * Sanitize a CSV field value to prevent formula injection and strip
 * control characters that could cause issues in spreadsheet applications.
 * If the value starts with a dangerous character, prefix with a single quote.
 * All ASCII control characters (0x00–0x1F, 0x7F) except \n are stripped.
 */
export function sanitizeCSVField(value: string): string {
  if (value.length === 0) return value;
  // Strip control characters (keep \n — it's handled by CSV quoting)
  // eslint-disable-next-line no-control-regex
  const cleaned = value.replace(/[\x00-\x09\x0B-\x1F\x7F]/g, "");
  if (CSV_INJECTION_CHARS.some((ch) => cleaned.startsWith(ch))) {
    return `'${cleaned}`;
  }
  return cleaned;
}

// ─── URL Validation for Webhook Partners ────────────────────────────────

/**
 * Blocked IP ranges for SSRF prevention.
 * Includes private networks, loopback, link-local, and cloud metadata.
 */
const BLOCKED_IP_PATTERNS = [
  /^127\./,                          // Loopback
  /^10\./,                           // Private Class A
  /^172\.(1[6-9]|2[0-9]|3[01])\./,  // Private Class B
  /^192\.168\./,                     // Private Class C
  /^169\.254\./,                     // Link-local / cloud metadata
  /^0\./,                            // Current network
  /^100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\./, // CGNAT
  /^::1$/,                           // IPv6 loopback
  /^fc00:/i,                         // IPv6 private
  /^fe80:/i,                         // IPv6 link-local
];

const BLOCKED_HOSTNAMES = [
  "localhost",
  "metadata.google.internal",
  "169.254.169.254",
  "metadata.google.com",
  "[::1]",
];

/**
 * Validate a webhook URL is safe (not pointing to internal/private networks).
 * Returns { valid: true } or { valid: false, reason: string }.
 */
export function validateWebhookUrl(url: string): { valid: boolean; reason?: string } {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { valid: false, reason: "Invalid URL format" };
  }

  // Must be HTTPS in production
  if (process.env.NODE_ENV === "production" && parsed.protocol !== "https:") {
    return { valid: false, reason: "Webhook URLs must use HTTPS in production" };
  }

  // Block non-HTTP(S) protocols
  if (!["http:", "https:"].includes(parsed.protocol)) {
    return { valid: false, reason: `Protocol ${parsed.protocol} is not allowed` };
  }

  // Check hostname against blocked list
  const hostname = parsed.hostname.toLowerCase();
  if (BLOCKED_HOSTNAMES.includes(hostname)) {
    return { valid: false, reason: `Hostname ${hostname} is not allowed` };
  }

  // Check IP address patterns
  for (const pattern of BLOCKED_IP_PATTERNS) {
    if (pattern.test(hostname)) {
      return { valid: false, reason: `IP address ${hostname} is in a blocked range (private/internal network)` };
    }
  }

  // Disallow ports commonly used for internal services
  const blockedPorts = ["6379", "5432", "3306", "27017", "9200", "2379", "8500"];
  if (parsed.port && blockedPorts.includes(parsed.port)) {
    return { valid: false, reason: `Port ${parsed.port} is not allowed for webhook URLs` };
  }

  return { valid: true };
}

// ─── Fetch with Timeout ─────────────────────────────────────────────────

/**
 * Wrapper around global fetch() that adds an AbortController timeout.
 * Prevents hung connections from blocking the event loop.
 */
export async function fetchWithTimeout(
  url: string | URL | Request,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<Response> {
  const { timeoutMs = 30_000, signal: externalSignal, ...fetchOptions } = options;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  // If an external signal is provided, abort our controller when it fires
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", () => controller.abort(), { once: true });
    }
  }

  try {
    const response = await fetch(url, {
      ...fetchOptions,
      signal: controller.signal,
    });
    return response;
  } catch (error: unknown) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error(`Request to ${String(url)} timed out after ${timeoutMs}ms`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

// ─── OAuth State Validation ─────────────────────────────────────────────

/**
 * Generate a cryptographically secure OAuth state parameter.
 * The state is stored server-side in Redis and compared on callback.
 */
export function generateOAuthState(): string {
  return crypto.randomBytes(32).toString("base64url");
}

/**
 * Validate OAuth state parameter using timing-safe comparison.
 */
export function validateOAuthState(received: string, expected: string): boolean {
  if (!received || !expected) return false;
  try {
    return crypto.timingSafeEqual(
      Buffer.from(received, "utf8"),
      Buffer.from(expected, "utf8")
    );
  } catch {
    // Length mismatch
    return false;
  }
}

// ─── API Key Hashing with bcrypt-compatible approach ────────────────────

/**
 * Hash an API key using scrypt (built-in, no external dependency).
 * Produces a string: salt$hash (both hex-encoded).
 * scrypt is memory-hard and resistant to GPU attacks (like bcrypt/Argon2).
 */
export async function hashApiKey(rawKey: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  return new Promise((resolve, reject) => {
    crypto.scrypt(rawKey, salt, 64, { N: 16384, r: 8, p: 1 }, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`${salt.toString("hex")}$${derivedKey.toString("hex")}`);
    });
  });
}

/**
 * Verify a raw API key against a stored scrypt hash.
 */
export async function verifyApiKeyHash(rawKey: string, storedHash: string): Promise<boolean> {
  const [saltHex, hashHex] = storedHash.split("$");
  if (!saltHex || !hashHex) return false;

  const salt = Buffer.from(saltHex, "hex");
  const expectedHash = Buffer.from(hashHex, "hex");

  return new Promise((resolve, reject) => {
    crypto.scrypt(rawKey, salt, 64, { N: 16384, r: 8, p: 1 }, (err, derivedKey) => {
      if (err) return reject(err);
      try {
        resolve(crypto.timingSafeEqual(derivedKey, expectedHash));
      } catch {
        resolve(false);
      }
    });
  });
}
