/**
 * PrismaMerchantRepository - Prisma implementation of IMerchantRepository
 * 
 * Source of truth for merchant data. Uses PostgreSQL via Prisma.
 * This implementation conforms to the IMerchantRepository interface
 * and can be wrapped with CachedRepository for Redis caching.
 */

import { prisma } from "../../database/prismaClient.js";
import { encrypt, decrypt } from "../../lib/encryption.js";
import { logger } from "../../utils/logger.js";
import type {
  IMerchantRepository,
  MerchantRecord,
  SessionMerchantBinding,
} from "../interfaces/IMerchantRepository.js";

// Type for Prisma Merchant record (inferred from prisma.merchant queries)
interface PrismaMerchant {
  id: string;
  storeDomain: string;
  encryptedAccessToken: string;
  encryptedStorefrontToken: string | null;
  apiVersion: string | null;
  authorizedAgentIds: string[];
  enabled: boolean;
  billingPlan: string;
  billingStatus: string;
  registeredAt: Date;
  updatedAt: Date;
}

/**
 * Normalize domain to consistent format.
 */
function normalizeDomain(domain: string): string {
  return domain.replace(/^https?:\/\//, "").toLowerCase().trim();
}

/**
 * Convert Prisma Merchant to MerchantRecord.
 */
function dbToRecord(merchant: PrismaMerchant): MerchantRecord {
  return {
    credentials: {
      storeDomain: merchant.storeDomain,
      accessToken: decrypt(merchant.encryptedAccessToken),
      storefrontAccessToken: merchant.encryptedStorefrontToken
        ? decrypt(merchant.encryptedStorefrontToken)
        : "",
      apiVersion: merchant.apiVersion || undefined,
    },
    authorizedAgentIds: merchant.authorizedAgentIds,
    enabled: merchant.enabled,
    registeredAt: merchant.registeredAt.toISOString(),
  };
}

/**
 * Prisma-based implementation of IMerchantRepository.
 * PostgreSQL is the source of truth for merchant data.
 */
export class PrismaMerchantRepository implements IMerchantRepository {
  /**
   * Save or update a merchant.
   */
  async saveMerchant(domain: string, record: MerchantRecord): Promise<void> {
    const normalizedDomain = normalizeDomain(domain);

    const data = {
      storeDomain: normalizedDomain,
      encryptedAccessToken: encrypt(record.credentials.accessToken),
      encryptedStorefrontToken: record.credentials.storefrontAccessToken
        ? encrypt(record.credentials.storefrontAccessToken)
        : null,
      apiVersion: record.credentials.apiVersion || null,
      authorizedAgentIds: record.authorizedAgentIds,
      enabled: record.enabled,
    };

    await prisma.merchant.upsert({
      where: { storeDomain: normalizedDomain },
      create: {
        ...data,
        registeredAt: record.registeredAt
          ? new Date(record.registeredAt)
          : new Date(),
      },
      update: data,
    });

    logger.info(
      { domain: normalizedDomain, agentCount: record.authorizedAgentIds.length },
      "[PrismaMerchantRepo] Merchant upserted"
    );
  }

  /**
   * Get a merchant by domain.
   */
  async getMerchant(domain: string): Promise<MerchantRecord | null> {
    const normalizedDomain = normalizeDomain(domain);

    const merchant = await prisma.merchant.findUnique({
      where: { storeDomain: normalizedDomain },
    });

    if (!merchant) return null;

    return dbToRecord(merchant);
  }

  /**
   * Delete a merchant.
   */
  async deleteMerchant(domain: string): Promise<void> {
    const normalizedDomain = normalizeDomain(domain);

    try {
      await prisma.merchant.delete({
        where: { storeDomain: normalizedDomain },
      });
      logger.info({ domain: normalizedDomain }, "[PrismaMerchantRepo] Merchant deleted");
    } catch {
      // Merchant may not exist, which is fine for delete operations
      logger.debug({ domain: normalizedDomain }, "[PrismaMerchantRepo] Merchant not found for deletion");
    }
  }

  /**
   * Legacy migration support - returns null as Prisma is the new source of truth.
   */
  async getLegacyMerchant(_domain: string): Promise<MerchantRecord | null> {
    // Legacy support is no longer needed when using Prisma as source of truth
    return null;
  }

  /**
   * Save session binding.
   * Note: Session bindings are short-lived and may remain in Redis.
   * For now, we store them in a separate table or skip DB storage.
   */
  async saveSessionBinding(
    sessionId: string,
    binding: SessionMerchantBinding
  ): Promise<void> {
    // Session bindings are typically short-lived (24h)
    // For now, log a warning - these should use the Redis layer
    logger.debug(
      { sessionId, agentId: binding.agentId },
      "[PrismaMerchantRepo] Session binding save requested - delegating to session storage"
    );
    // Session bindings remain in Redis for now as they are ephemeral
    throw new Error("Session bindings should use Redis directly - see migration guide");
  }

  /**
   * Get session binding.
   */
  async getSessionBinding(
    _sessionId: string
  ): Promise<SessionMerchantBinding | null> {
    // Session bindings are stored in Redis
    throw new Error("Session bindings should use Redis directly - see migration guide");
  }

  /**
   * Delete session binding.
   */
  async deleteSessionBinding(_sessionId: string): Promise<void> {
    // Session bindings are stored in Redis
    throw new Error("Session bindings should use Redis directly - see migration guide");
  }

  /**
   * Scan merchant keys - not applicable for Prisma.
   */
  async scanMerchantKeys(
    _pattern: string,
    count: number
  ): Promise<{ cursor: string; keys: string[] }> {
    // For Prisma, we use pagination instead of scan
    const merchants = await prisma.merchant.findMany({
      take: count,
      select: { storeDomain: true },
    });

    return {
      cursor: "0", // Prisma doesn't use cursors like Redis
      keys: merchants.map((m: { storeDomain: string }) => m.storeDomain),
    };
  }

  /**
   * Get raw merchant value - not applicable for Prisma.
   */
  async getRawMerchantValue(_key: string): Promise<string | null> {
    // Not applicable for Prisma - return null
    return null;
  }

  // ── Extended methods for the unified architecture ───────────────────────────

  /**
   * List all merchants.
   */
  async listAllMerchants(): Promise<MerchantRecord[]> {
    const merchants = await prisma.merchant.findMany({
      orderBy: { registeredAt: "desc" },
    });

    return merchants.map(dbToRecord);
  }

  /**
   * Update merchant enabled status.
   */
  async setMerchantEnabled(domain: string, enabled: boolean): Promise<boolean> {
    const normalizedDomain = normalizeDomain(domain);

    try {
      await prisma.merchant.update({
        where: { storeDomain: normalizedDomain },
        data: { enabled },
      });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Get merchant ID by domain.
   */
  async getMerchantId(domain: string): Promise<string | null> {
    const normalizedDomain = normalizeDomain(domain);

    const merchant = await prisma.merchant.findUnique({
      where: { storeDomain: normalizedDomain },
      select: { id: true },
    });

    return merchant?.id || null;
  }
}
