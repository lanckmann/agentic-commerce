/**
 * CachedAuditLogRepository - Prisma + Redis caching layer for audit logs
 * 
 * Note: Audit logs are compliance-critical. We use caching sparingly:
 * - Writes ALWAYS go to Prisma (source of truth)
 * - Individual entry reads are cached (for dashboard display)
 * - List operations bypass cache (to ensure freshness)
 * - Stats are computed from database (no caching)
 */

import { PrismaAuditLogRepository } from "../prisma/PrismaAuditLogRepository.js";
import { RedisCacheStore } from "../core/RedisCacheStore.js";
import { logger } from "../../utils/logger.js";
import type {
  IAuditLogRepository,
  AuditLogEntry,
} from "../interfaces/IAuditLogRepository.js";
import type { CacheStats } from "../core/types.js";

const AUDIT_ENTRY_CACHE_TTL = 300; // 5 minutes - short TTL for audit entries

/**
 * CachedAuditLogRepository - Combines Prisma source of truth with Redis caching.
 * 
 * Caching strategy for audit logs:
 * - saveEntry: Write-through (Prisma first, then cache)
 * - getEntry: Read-through (cache first, then Prisma)
 * - List operations: No caching (always fresh from Prisma)
 * - Stats: No caching (computed from database)
 */
export class CachedAuditLogRepository implements IAuditLogRepository {
  private readonly prismaRepo: PrismaAuditLogRepository;
  private readonly entryCache: RedisCacheStore<AuditLogEntry>;
  
  private stats: CacheStats = {
    hits: 0,
    misses: 0,
    writes: 0,
    deletes: 0,
    errors: 0,
    hitRate: 0,
  };

  constructor() {
    this.prismaRepo = new PrismaAuditLogRepository();
    this.entryCache = new RedisCacheStore<AuditLogEntry>(
      "audit:cache",
      AUDIT_ENTRY_CACHE_TTL
    );
  }

  private updateHitRate(): void {
    const total = this.stats.hits + this.stats.misses;
    this.stats.hitRate = total > 0 ? this.stats.hits / total : 0;
  }

  // ── Write operations ───────────────────────────────────────────────────────

  /**
   * Save audit entry with write-through caching.
   * ALWAYS writes to Prisma first (compliance requirement).
   */
  async saveEntry(entry: AuditLogEntry): Promise<void> {
    // Write to source of truth first (CRITICAL for compliance)
    await this.prismaRepo.saveEntry(entry);

    // Write-through: update cache
    try {
      await this.entryCache.set(entry.id, entry, AUDIT_ENTRY_CACHE_TTL);
      this.stats.writes++;
      logger.debug({ id: entry.id }, "[CachedAuditLogRepo] Entry cached");
    } catch (error) {
      this.stats.errors++;
      logger.warn({ error, id: entry.id }, "[CachedAuditLogRepo] Failed to cache entry");
    }
  }

  /**
   * Add to global list - delegates to Prisma (no caching for lists).
   */
  async addToGlobalList(id: string): Promise<void> {
    await this.prismaRepo.addToGlobalList(id);
  }

  /**
   * Add to merchant list - delegates to Prisma (no caching for lists).
   */
  async addToMerchantList(merchantDomain: string, id: string): Promise<void> {
    await this.prismaRepo.addToMerchantList(merchantDomain, id);
  }

  // ── Read operations ────────────────────────────────────────────────────────

  /**
   * Get entry with read-through caching.
   */
  async getEntry(id: string): Promise<AuditLogEntry | null> {
    // Check cache first
    try {
      const cached = await this.entryCache.get(id);
      if (cached !== null) {
        this.stats.hits++;
        this.updateHitRate();
        logger.debug({ id }, "[CachedAuditLogRepo] Cache hit");
        return cached;
      }
    } catch (error) {
      this.stats.errors++;
      logger.warn({ error, id }, "[CachedAuditLogRepo] Cache read error");
    }

    // Cache miss: fetch from Prisma
    this.stats.misses++;
    this.updateHitRate();

    const entry = await this.prismaRepo.getEntry(id);

    // Populate cache
    if (entry !== null) {
      try {
        await this.entryCache.set(id, entry, AUDIT_ENTRY_CACHE_TTL);
        this.stats.writes++;
      } catch (error) {
        this.stats.errors++;
        logger.warn({ error, id }, "[CachedAuditLogRepo] Failed to populate cache");
      }
    }

    return entry;
  }

  /**
   * Get global ID list - no caching (always fresh from Prisma).
   */
  async getGlobalIdList(): Promise<string[]> {
    return this.prismaRepo.getGlobalIdList();
  }

  /**
   * Get merchant ID list - no caching (always fresh from Prisma).
   */
  async getMerchantIdList(merchantDomain: string): Promise<string[]> {
    return this.prismaRepo.getMerchantIdList(merchantDomain);
  }

  // ── Stats operations ───────────────────────────────────────────────────────

  /**
   * Increment stat - delegates to Prisma.
   */
  async incrementStat(key: string): Promise<void> {
    await this.prismaRepo.incrementStat(key);
  }

  /**
   * Get stat value - no caching (computed from database).
   */
  async getStatValue(key: string): Promise<number> {
    return this.prismaRepo.getStatValue(key);
  }

  // ── Cache management ───────────────────────────────────────────────────────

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
   * Invalidate cache for a specific entry.
   */
  async invalidateCache(id: string): Promise<void> {
    try {
      await this.entryCache.delete(id);
      this.stats.deletes++;
    } catch (error) {
      this.stats.errors++;
      logger.warn({ error, id }, "[CachedAuditLogRepo] Failed to invalidate cache");
    }
  }
}
