/**
 * CachedMerchantRepository - Prisma + Redis caching layer
 * 
 * Implements IMerchantRepository with:
 * - Prisma (PostgreSQL) as source of truth
 * - Redis as transparent cache layer with write-through
 * 
 * Architecture:
 *   Service → CachedMerchantRepository → Redis Cache
 *                                      ↓ cache miss
 *                                      PrismaMerchantRepository → PostgreSQL
 */

import { PrismaMerchantRepository } from "../prisma/PrismaMerchantRepository.js";
import { RedisCacheStore } from "../core/RedisCacheStore.js";
import { RedisStore } from "../../cache/redisClient.js";
import { logger } from "../../utils/logger.js";
import type {
  IMerchantRepository,
  MerchantRecord,
  SessionMerchantBinding,
} from "../interfaces/IMerchantRepository.js";
import type { CacheStats } from "../core/types.js";

const MERCHANT_CACHE_TTL = 1800; // 30 minutes
const SESSION_BINDING_TTL = 86400; // 24 hours

/**
 * CachedMerchantRepository - Combines Prisma source of truth with Redis caching.
 * 
 * This class implements the full IMerchantRepository interface with:
 * - Write-through caching: writes go to Prisma first, then update cache
 * - Read-through caching: reads check cache first, populate on miss
 * - Session bindings remain Redis-only (ephemeral data)
 */
export class CachedMerchantRepository implements IMerchantRepository {
  private readonly prismaRepo: PrismaMerchantRepository;
  private readonly merchantCache: RedisCacheStore<MerchantRecord>;
  private readonly sessionBindingStore: RedisStore<SessionMerchantBinding>;
  
  private stats: CacheStats = {
    hits: 0,
    misses: 0,
    writes: 0,
    deletes: 0,
    errors: 0,
    hitRate: 0,
  };

  constructor() {
    this.prismaRepo = new PrismaMerchantRepository();
    this.merchantCache = new RedisCacheStore<MerchantRecord>(
      "merchant:cache",
      MERCHANT_CACHE_TTL
    );
    this.sessionBindingStore = new RedisStore<SessionMerchantBinding>(
      "merchant:session",
      SESSION_BINDING_TTL
    );
  }

  private updateHitRate(): void {
    const total = this.stats.hits + this.stats.misses;
    this.stats.hitRate = total > 0 ? this.stats.hits / total : 0;
  }

  // ── Merchant CRUD with caching ─────────────────────────────────────────────

  /**
   * Save merchant with write-through caching.
   * 1. Write to Prisma (source of truth)
   * 2. Update Redis cache
   */
  async saveMerchant(domain: string, record: MerchantRecord): Promise<void> {
    // Write to source of truth first
    await this.prismaRepo.saveMerchant(domain, record);

    // Write-through: update cache
    try {
      await this.merchantCache.set(domain, record, MERCHANT_CACHE_TTL);
      this.stats.writes++;
      logger.debug({ domain }, "[CachedMerchantRepo] Cache updated (write-through)");
    } catch (error) {
      this.stats.errors++;
      logger.warn({ error, domain }, "[CachedMerchantRepo] Failed to update cache on save");
    }
  }

  /**
   * Get merchant with read-through caching.
   * 1. Check Redis cache first
   * 2. On cache miss, fetch from Prisma and populate cache
   */
  async getMerchant(domain: string): Promise<MerchantRecord | null> {
    // Read-through: check cache first
    try {
      const cached = await this.merchantCache.get(domain);
      if (cached !== null) {
        this.stats.hits++;
        this.updateHitRate();
        logger.debug({ domain }, "[CachedMerchantRepo] Cache hit");
        return cached;
      }
    } catch (error) {
      this.stats.errors++;
      logger.warn({ error, domain }, "[CachedMerchantRepo] Cache read error, falling back to Prisma");
    }

    // Cache miss: fetch from source of truth
    this.stats.misses++;
    this.updateHitRate();
    logger.debug({ domain }, "[CachedMerchantRepo] Cache miss, fetching from Prisma");

    const record = await this.prismaRepo.getMerchant(domain);

    // Populate cache on successful fetch
    if (record !== null) {
      try {
        await this.merchantCache.set(domain, record, MERCHANT_CACHE_TTL);
        this.stats.writes++;
        logger.debug({ domain }, "[CachedMerchantRepo] Cache populated");
      } catch (error) {
        this.stats.errors++;
        logger.warn({ error, domain }, "[CachedMerchantRepo] Failed to populate cache");
      }
    }

    return record;
  }

  /**
   * Delete merchant with cache invalidation.
   */
  async deleteMerchant(domain: string): Promise<void> {
    // Delete from source of truth first
    await this.prismaRepo.deleteMerchant(domain);

    // Invalidate cache
    try {
      await this.merchantCache.delete(domain);
      this.stats.deletes++;
      logger.debug({ domain }, "[CachedMerchantRepo] Cache invalidated");
    } catch (error) {
      this.stats.errors++;
      logger.warn({ error, domain }, "[CachedMerchantRepo] Failed to invalidate cache on delete");
    }
  }

  /**
   * Legacy migration support - delegates to Prisma repo.
   */
  async getLegacyMerchant(domain: string): Promise<MerchantRecord | null> {
    return this.prismaRepo.getLegacyMerchant(domain);
  }

  // ── Session bindings (Redis-only, ephemeral data) ──────────────────────────

  async saveSessionBinding(
    sessionId: string,
    binding: SessionMerchantBinding
  ): Promise<void> {
    await this.sessionBindingStore.set(sessionId, binding);
  }

  async getSessionBinding(
    sessionId: string
  ): Promise<SessionMerchantBinding | null> {
    return this.sessionBindingStore.get(sessionId);
  }

  async deleteSessionBinding(sessionId: string): Promise<void> {
    await this.sessionBindingStore.delete(sessionId);
  }

  // ── Scan operations ────────────────────────────────────────────────────────

  async scanMerchantKeys(
    pattern: string,
    count: number
  ): Promise<{ cursor: string; keys: string[] }> {
    // Delegate to Prisma for listing
    return this.prismaRepo.scanMerchantKeys(pattern, count);
  }

  async getRawMerchantValue(_key: string): Promise<string | null> {
    // Not applicable for the cached architecture
    return null;
  }

  // ── Cache management ───────────────────────────────────────────────────────

  /**
   * Invalidate cache for a specific merchant.
   */
  async invalidateCache(domain: string): Promise<void> {
    try {
      await this.merchantCache.delete(domain);
      this.stats.deletes++;
      logger.debug({ domain }, "[CachedMerchantRepo] Cache manually invalidated");
    } catch (error) {
      this.stats.errors++;
      logger.warn({ error, domain }, "[CachedMerchantRepo] Failed to invalidate cache");
    }
  }

  /**
   * Force refresh from Prisma (bypass cache on read, update cache).
   */
  async refresh(domain: string): Promise<MerchantRecord | null> {
    const record = await this.prismaRepo.getMerchant(domain);

    if (record !== null) {
      try {
        await this.merchantCache.set(domain, record, MERCHANT_CACHE_TTL);
        this.stats.writes++;
        logger.debug({ domain }, "[CachedMerchantRepo] Cache refreshed from Prisma");
      } catch (error) {
        this.stats.errors++;
        logger.warn({ error, domain }, "[CachedMerchantRepo] Failed to refresh cache");
      }
    } else {
      await this.invalidateCache(domain);
    }

    return record;
  }

  /**
   * Get cache statistics.
   */
  getCacheStats(): CacheStats {
    return { ...this.stats };
  }

  /**
   * Reset cache statistics.
   */
  resetCacheStats(): void {
    this.stats = {
      hits: 0,
      misses: 0,
      writes: 0,
      deletes: 0,
      errors: 0,
      hitRate: 0,
    };
  }

  /**
   * Check if a merchant is cached.
   */
  async isCached(domain: string): Promise<boolean> {
    try {
      return await this.merchantCache.exists(domain);
    } catch (_error) {
      this.stats.errors++;
      return false;
    }
  }

  // ── Extended methods ───────────────────────────────────────────────────────

  /**
   * List all merchants (no caching for bulk operations).
   */
  async listAllMerchants(): Promise<MerchantRecord[]> {
    return this.prismaRepo.listAllMerchants();
  }

  /**
   * Update merchant enabled status with cache invalidation.
   */
  async setMerchantEnabled(domain: string, enabled: boolean): Promise<boolean> {
    const result = await this.prismaRepo.setMerchantEnabled(domain, enabled);
    if (result) {
      await this.invalidateCache(domain);
    }
    return result;
  }

  /**
   * Get merchant ID by domain.
   */
  async getMerchantId(domain: string): Promise<string | null> {
    return this.prismaRepo.getMerchantId(domain);
  }
}
