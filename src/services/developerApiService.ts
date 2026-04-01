/**
 * Developer API Service — Public API Key Management
 * ──────────────────────────────────────────────────
 * Enables third-party developers to build integrations with
 * the Agentic Commerce Engine. Merchants can:
 *   - Generate API keys for developer access
 *   - Set rate limits and scopes per key
 *   - View usage stats per key
 *   - Revoke keys
 *
 * Architecture: Uses repository pattern for data access abstraction.
 * The service depends on IApiKeyRepository interface, allowing
 * future migration to PostgreSQL without modifying this code.
 *
 * API keys grant access to read-only catalog endpoints and
 * selected A2A intents, depending on scope.
 */

import { logger } from "../utils/logger.js";
import crypto from "node:crypto";
import { hashApiKey, verifyApiKeyHash } from "../lib/security.js";
import { getApiKeyRepository } from "../repositories/index.js";
import type { IApiKeyRepository } from "../repositories/interfaces/IApiKeyRepository.js";

// Re-export types from repository interface for backward compatibility
export type {
  ApiScope,
  DeveloperApiKey,
  ApiKeyLookup,
} from "../repositories/interfaces/IApiKeyRepository.js";

import type {
  ApiScope,
  DeveloperApiKey,
} from "../repositories/interfaces/IApiKeyRepository.js";

export interface ApiKeyCreateResult {
  key: DeveloperApiKey;
  /** The raw key — only returned once at creation time */
  rawKey: string;
}

export interface ApiKeyUsageStats {
  keyId: string;
  name: string;
  totalRequests: number;
  last24hRequests: number;
  last7dRequests: number;
  lastUsedAt: string | null;
  scopeUsage: Record<string, number>;
}

export interface DeveloperPortalStats {
  totalKeys: number;
  activeKeys: number;
  revokedKeys: number;
  totalRequests: number;
  keys: Array<{
    id: string;
    name: string;
    keyPrefix: string;
    scopes: ApiScope[];
    revoked: boolean;
    totalRequests: number;
    lastUsedAt: string | null;
    createdAt: string;
  }>;
}

// ─── Repository Access ───────────────────────────────────────────────────────

let _repository: IApiKeyRepository | null = null;

function getRepository(): IApiKeyRepository {
  if (!_repository) {
    _repository = getApiKeyRepository();
  }
  return _repository;
}

/**
 * Inject a custom repository (useful for testing)
 */
export function setApiKeyRepository(repo: IApiKeyRepository): void {
  _repository = repo;
}

// ─── Key Generation ─────────────────────────────────────────────────────────

function generateApiKey(): string {
  const prefix = "ace"; // Agentic Commerce Engine
  const random = crypto.randomBytes(24).toString("base64url");
  return `${prefix}_${random}`;
}

/**
 * @deprecated Use hashApiKey() from security.ts for new keys (scrypt-based).
 * Kept for backward compatibility with existing SHA-256 hashed keys.
 */
function hashKeySHA256(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

// ─── CRUD Operations ─────────────────────────────────────────────────────────

export async function createApiKey(
  merchantDomain: string,
  name: string,
  description: string,
  scopes: ApiScope[],
  options?: {
    rateLimitPerMinute?: number;
    expiresInDays?: number;
  }
): Promise<ApiKeyCreateResult> {
  const repo = getRepository();
  const rawKey = generateApiKey();
  // SECURITY FIX: Use scrypt (memory-hard) instead of SHA-256 for key hashing
  const keyHash = await hashApiKey(rawKey);
  const keyPrefix = rawKey.slice(0, 12); // e.g. "ace_aBcDeFgH"
  // Also store SHA-256 lookup for fast key identification (non-secret)
  const lookupHash = hashKeySHA256(rawKey);

  const id = `key_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const apiKey: DeveloperApiKey = {
    id,
    merchantDomain,
    name,
    description,
    keyHash,
    keyPrefix,
    scopes: scopes.length > 0 ? scopes : ["catalog:read"],
    rateLimitPerMinute: options?.rateLimitPerMinute || 60,
    createdAt: new Date().toISOString(),
    lastUsedAt: null,
    expiresAt: options?.expiresInDays
      ? new Date(Date.now() + options.expiresInDays * 86400000).toISOString()
      : null,
    revoked: false,
    revokedAt: null,
    totalRequests: 0,
  };

  await repo.saveKey(merchantDomain, id, apiKey);

  // Track in merchant key list
  await repo.addKeyToMerchantList(merchantDomain, id);

  // SHA-256 hash → keyId lookup for fast identification during authentication
  await repo.saveKeyLookup(lookupHash, { keyId: id, merchantDomain });

  logger.info(
    { merchant: merchantDomain, keyId: id, scopes },
    "[DevAPI] API key created"
  );

  return { key: apiKey, rawKey };
}

export async function getApiKey(
  merchantDomain: string,
  keyId: string
): Promise<DeveloperApiKey | null> {
  return getRepository().getKey(merchantDomain, keyId);
}

export async function revokeApiKey(
  merchantDomain: string,
  keyId: string
): Promise<boolean> {
  const repo = getRepository();
  const key = await repo.getKey(merchantDomain, keyId);
  if (!key) return false;

  key.revoked = true;
  key.revokedAt = new Date().toISOString();

  await repo.saveKey(merchantDomain, keyId, key);

  logger.info({ merchant: merchantDomain, keyId }, "[DevAPI] API key revoked");
  return true;
}

// ─── Authentication ─────────────────────────────────────────────────────────

export interface ValidateResult {
  valid: boolean;
  key?: DeveloperApiKey;
  error?: string;
}

export async function validateApiKey(rawKey: string): Promise<ValidateResult> {
  const repo = getRepository();
  try {
    // Step 1: Use SHA-256 for fast lookup (non-secret, just for identification)
    const lookupHash = hashKeySHA256(rawKey);
    const lookup = await repo.getKeyLookup(lookupHash);

    if (!lookup) {
      return { valid: false, error: "Invalid API key" };
    }

    const key = await repo.getKey(lookup.merchantDomain, lookup.keyId);
    if (!key) {
      return { valid: false, error: "API key not found" };
    }

    if (key.revoked) {
      return { valid: false, error: "API key has been revoked" };
    }

    if (key.expiresAt && new Date(key.expiresAt) < new Date()) {
      return { valid: false, error: "API key has expired" };
    }

    // SECURITY FIX: Verify the raw key against the scrypt hash stored in the key record.
    // This ensures that even if the lookup table (SHA-256) is compromised,
    // the attacker cannot forge a valid key without the scrypt hash match.
    const isHashValid = await verifyApiKeyHash(rawKey, key.keyHash);
    if (!isHashValid) {
      // Fallback: check if this is a legacy SHA-256 hash (migration period)
      const legacyHash = hashKeySHA256(rawKey);
      const legacyBuf = Buffer.from(legacyHash);
      const storedBuf = Buffer.from(key.keyHash);
      const hashMatch = legacyBuf.length === storedBuf.length && crypto.timingSafeEqual(legacyBuf, storedBuf);
      if (!hashMatch) {
        logger.warn({ keyId: key.id }, "[DevAPI] Key hash verification failed");
        return { valid: false, error: "API key verification failed" };
      }
      // Legacy key detected — rehash with scrypt for future lookups
      logger.info({ keyId: key.id }, "[DevAPI] Migrating legacy key to scrypt hash");
      key.keyHash = await hashApiKey(rawKey);
    }

    // Update usage
    key.lastUsedAt = new Date().toISOString();
    key.totalRequests++;
    await repo.saveKey(lookup.merchantDomain, lookup.keyId, key);

    return { valid: true, key };
  } catch (error) {
    logger.error({ error }, "[DevAPI] Key validation failed");
    return { valid: false, error: "Internal validation error" };
  }
}

export function hasScope(key: DeveloperApiKey, scope: ApiScope): boolean {
  return key.scopes.includes(scope);
}

// ─── Usage Tracking ─────────────────────────────────────────────────────────

export async function trackApiUsage(
  merchantDomain: string,
  keyId: string,
  scope: string
): Promise<void> {
  const repo = getRepository();
  try {
    const entries = await repo.getUsage(merchantDomain, keyId);

    entries.unshift({
      timestamp: new Date().toISOString(),
      scope,
    });

    // Cap at 10000 entries
    const cappedEntries = entries.length > 10000 ? entries.slice(0, 10000) : entries;

    await repo.saveUsage(merchantDomain, keyId, cappedEntries);
  } catch {
    // non-critical
  }
}

// ─── Portal Stats ───────────────────────────────────────────────────────────

export async function getDeveloperPortalStats(
  merchantDomain: string
): Promise<DeveloperPortalStats> {
  const repo = getRepository();
  const stats: DeveloperPortalStats = {
    totalKeys: 0,
    activeKeys: 0,
    revokedKeys: 0,
    totalRequests: 0,
    keys: [],
  };

  try {
    const keyIds = await repo.getMerchantKeyIds(merchantDomain);
    if (keyIds.length === 0) return stats;

    for (const keyId of keyIds) {
      const key = await repo.getKey(merchantDomain, keyId);
      if (!key) continue;

      stats.totalKeys++;
      if (key.revoked) {
        stats.revokedKeys++;
      } else {
        stats.activeKeys++;
      }
      stats.totalRequests += key.totalRequests;

      stats.keys.push({
        id: key.id,
        name: key.name,
        keyPrefix: key.keyPrefix,
        scopes: key.scopes,
        revoked: key.revoked,
        totalRequests: key.totalRequests,
        lastUsedAt: key.lastUsedAt,
        createdAt: key.createdAt,
      });
    }

    return stats;
  } catch (error) {
    logger.error({ error, merchant: merchantDomain }, "[DevAPI] Failed to get portal stats");
    return stats;
  }
}
