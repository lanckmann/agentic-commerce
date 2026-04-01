/**
 * API Key Repository
 * 
 * PostgreSQL-backed API key management.
 * Compatible with existing DeveloperApiService API.
 */

import { prisma } from "../prismaClient.js";
import { getMerchantId } from "./merchantRepository.js";
import { hashApiKey, verifyApiKeyHash } from "../../lib/security.js";
import { hashSHA256 } from "../../lib/encryption.js";
import { logger } from "../../utils/logger.js";
import crypto from "node:crypto";
import type { ApiKey } from "@prisma/client";

// ─────────────────────────────────────────────────────────────────────────────
// Types (compatible with existing DeveloperApiService)
// ─────────────────────────────────────────────────────────────────────────────

export type ApiScope =
  | "catalog:read"
  | "checkout:create"
  | "analytics:read"
  | "a2a:send"
  | "loyalty:read";

export interface DeveloperApiKey {
  id: string;
  merchantDomain: string;
  name: string;
  description: string;
  keyHash: string;
  keyPrefix: string;
  scopes: ApiScope[];
  rateLimitPerMinute: number;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revoked: boolean;
  revokedAt: string | null;
  totalRequests: number;
}

export interface ApiKeyCreateResult {
  key: DeveloperApiKey;
  rawKey: string;
}

export interface ValidateResult {
  valid: boolean;
  key?: DeveloperApiKey;
  error?: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function generateApiKey(): string {
  const prefix = "ace";
  const random = crypto.randomBytes(24).toString("base64url");
  return `${prefix}_${random}`;
}

function dbToKey(apiKey: ApiKey & { merchant?: { storeDomain: string } }): DeveloperApiKey {
  return {
    id: apiKey.id,
    merchantDomain: apiKey.merchant?.storeDomain || "",
    name: apiKey.name,
    description: apiKey.description || "",
    keyHash: apiKey.keyHash,
    keyPrefix: apiKey.keyPrefix,
    scopes: apiKey.scopes as ApiScope[],
    rateLimitPerMinute: apiKey.rateLimitPerMinute,
    createdAt: apiKey.createdAt.toISOString(),
    lastUsedAt: apiKey.lastUsedAt?.toISOString() || null,
    expiresAt: apiKey.expiresAt?.toISOString() || null,
    revoked: apiKey.revoked,
    revokedAt: apiKey.revokedAt?.toISOString() || null,
    totalRequests: apiKey.totalRequests,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Repository Methods
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Create a new API key
 */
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
  const merchantId = await getMerchantId(merchantDomain);
  if (!merchantId) {
    throw new Error(`Merchant not found: ${merchantDomain}`);
  }

  const rawKey = generateApiKey();
  const keyHash = await hashApiKey(rawKey);
  const keyPrefix = rawKey.slice(0, 12);
  const lookupHash = hashSHA256(rawKey);

  const apiKey = await prisma.apiKey.create({
    data: {
      merchantId,
      name,
      description: description || null,
      keyPrefix,
      keyHash,
      lookupHash,
      scopes: scopes.length > 0 ? scopes : ["catalog:read"],
      rateLimitPerMinute: options?.rateLimitPerMinute || 60,
      expiresAt: options?.expiresInDays
        ? new Date(Date.now() + options.expiresInDays * 86400000)
        : null,
    },
    include: { merchant: { select: { storeDomain: true } } },
  });

  logger.info(
    { merchant: merchantDomain, keyId: apiKey.id, scopes },
    "[ApiKeyRepo] API key created"
  );

  return { key: dbToKey(apiKey), rawKey };
}

/**
 * Get API key by ID
 */
export async function getApiKey(
  merchantDomain: string,
  keyId: string
): Promise<DeveloperApiKey | null> {
  const merchantId = await getMerchantId(merchantDomain);
  if (!merchantId) return null;

  const apiKey = await prisma.apiKey.findFirst({
    where: { id: keyId, merchantId },
    include: { merchant: { select: { storeDomain: true } } },
  });

  return apiKey ? dbToKey(apiKey) : null;
}

/**
 * Validate API key
 */
export async function validateApiKey(rawKey: string): Promise<ValidateResult> {
  try {
    const lookupHash = hashSHA256(rawKey);

    const apiKey = await prisma.apiKey.findUnique({
      where: { lookupHash },
      include: { merchant: { select: { storeDomain: true } } },
    });

    if (!apiKey) {
      return { valid: false, error: "Invalid API key" };
    }

    if (apiKey.revoked) {
      return { valid: false, error: "API key has been revoked" };
    }

    if (apiKey.expiresAt && apiKey.expiresAt < new Date()) {
      return { valid: false, error: "API key has expired" };
    }

    // Verify scrypt hash
    const isValid = await verifyApiKeyHash(rawKey, apiKey.keyHash);
    if (!isValid) {
      // Fallback: legacy SHA-256 hash check
      const legacyHash = hashSHA256(rawKey);
      if (legacyHash !== apiKey.keyHash) {
        logger.warn({ keyId: apiKey.id }, "[ApiKeyRepo] Key hash verification failed");
        return { valid: false, error: "API key verification failed" };
      }
      // Migrate to scrypt
      const newHash = await hashApiKey(rawKey);
      await prisma.apiKey.update({
        where: { id: apiKey.id },
        data: { keyHash: newHash },
      });
    }

    // Update usage stats
    await prisma.apiKey.update({
      where: { id: apiKey.id },
      data: {
        lastUsedAt: new Date(),
        totalRequests: { increment: 1 },
      },
    });

    return { valid: true, key: dbToKey(apiKey) };
  } catch (error) {
    logger.error({ error }, "[ApiKeyRepo] Validation failed");
    return { valid: false, error: "Internal validation error" };
  }
}

/**
 * Revoke API key
 */
export async function revokeApiKey(
  merchantDomain: string,
  keyId: string
): Promise<boolean> {
  const merchantId = await getMerchantId(merchantDomain);
  if (!merchantId) return false;

  try {
    await prisma.apiKey.update({
      where: { id: keyId, merchantId },
      data: {
        revoked: true,
        revokedAt: new Date(),
      },
    });
    logger.info({ merchant: merchantDomain, keyId }, "[ApiKeyRepo] Key revoked");
    return true;
  } catch {
    return false;
  }
}

/**
 * Track API usage
 */
export async function trackApiUsage(
  keyId: string,
  scope: string
): Promise<void> {
  try {
    await prisma.apiKeyUsageLog.create({
      data: {
        apiKeyId: keyId,
        scope,
      },
    });
  } catch {
    // Non-critical
  }
}

/**
 * Get developer portal stats for a merchant
 */
export async function getDeveloperPortalStats(merchantDomain: string): Promise<{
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
}> {
  const merchantId = await getMerchantId(merchantDomain);
  if (!merchantId) {
    return { totalKeys: 0, activeKeys: 0, revokedKeys: 0, totalRequests: 0, keys: [] };
  }

  const keys = await prisma.apiKey.findMany({
    where: { merchantId },
    orderBy: { createdAt: "desc" },
  });

  const totalRequests = keys.reduce((sum, k) => sum + k.totalRequests, 0);
  const revokedKeys = keys.filter((k) => k.revoked).length;

  return {
    totalKeys: keys.length,
    activeKeys: keys.length - revokedKeys,
    revokedKeys,
    totalRequests,
    keys: keys.map((k) => ({
      id: k.id,
      name: k.name,
      keyPrefix: k.keyPrefix,
      scopes: k.scopes as ApiScope[],
      revoked: k.revoked,
      totalRequests: k.totalRequests,
      lastUsedAt: k.lastUsedAt?.toISOString() || null,
      createdAt: k.createdAt.toISOString(),
    })),
  };
}

export function hasScope(key: DeveloperApiKey, scope: ApiScope): boolean {
  return key.scopes.includes(scope);
}
