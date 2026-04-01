/**
 * CachedRepository<T> - Generic Cache Decorator
 * 
 * Implements the decorator pattern to wrap any repository with transparent
 * Redis caching. Uses write-through strategy: writes go to both cache and
 * source, reads check cache first then fall back to source.
 * 
 * Architecture:
 *   ┌─────────────────┐
 *   │  CachedRepo<T>  │ ◄── Service calls this
 *   └────────┬────────┘
 *            │ cache miss
 *            ▼
 *   ┌─────────────────┐     ┌─────────────────┐
 *   │   Redis Cache   │ ◄── │  Prisma Repo    │ (source of truth)
 *   └─────────────────┘     └─────────────────┘
 */

import type {
  IRepository,
  ICachedRepository,
  ICacheStore,
  CacheConfig,
  CacheStats,
} from "./types.js";
import { logger } from "../../utils/logger.js";

/**
 * Default cache configuration.
 */
const DEFAULT_CONFIG: Required<CacheConfig> = {
  ttlSeconds: 3600, // 1 hour
  keyPrefix: "repo",
  writeThrough: true,
  readThrough: true,
  keyGenerator: (entity: unknown) => {
    if (typeof entity === "object" && entity !== null && "id" in entity) {
      return String((entity as { id: unknown }).id);
    }
    throw new Error("Cannot generate cache key: entity has no 'id' field");
  },
};

/**
 * CachedRepository - Generic caching decorator for repositories.
 * 
 * @template T - Entity type
 * @template K - Key type (default: string)
 * 
 * @example
 * ```typescript
 * const prismaRepo = new PrismaMerchantRepository();
 * const cacheStore = new RedisCacheStore<MerchantRecord>("merchant");
 * const cachedRepo = new CachedRepository(prismaRepo, cacheStore, {
 *   ttlSeconds: 1800,
 *   keyPrefix: "merchant",
 * });
 * 
 * // Now use cachedRepo - caching is transparent
 * const merchant = await cachedRepo.findById("example.myshopify.com");
 * ```
 */
export class CachedRepository<T, K = string> implements ICachedRepository<T, K> {
  private readonly source: IRepository<T, K>;
  private readonly cache: ICacheStore<T>;
  private readonly config: Required<CacheConfig>;
  private stats: CacheStats;

  constructor(
    source: IRepository<T, K>,
    cache: ICacheStore<T>,
    config: Partial<CacheConfig> = {}
  ) {
    this.source = source;
    this.cache = cache;
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.stats = this.createEmptyStats();
  }

  private createEmptyStats(): CacheStats {
    return {
      hits: 0,
      misses: 0,
      writes: 0,
      deletes: 0,
      errors: 0,
      hitRate: 0,
    };
  }

  private getCacheKey(id: K): string {
    return `${this.config.keyPrefix}:${String(id)}`;
  }

  private updateHitRate(): void {
    const total = this.stats.hits + this.stats.misses;
    this.stats.hitRate = total > 0 ? this.stats.hits / total : 0;
  }

  /**
   * Find entity by ID with read-through caching.
   * 1. Check cache first
   * 2. On cache miss, fetch from source and populate cache
   */
  async findById(id: K): Promise<T | null> {
    const cacheKey = this.getCacheKey(id);

    // Read-through: check cache first
    if (this.config.readThrough) {
      try {
        const cached = await this.cache.get(cacheKey);
        if (cached !== null) {
          this.stats.hits++;
          this.updateHitRate();
          logger.debug({ key: cacheKey }, "[CachedRepo] Cache hit");
          return cached;
        }
      } catch (error) {
        this.stats.errors++;
        logger.warn({ error, key: cacheKey }, "[CachedRepo] Cache read error, falling back to source");
      }
    }

    // Cache miss: fetch from source
    this.stats.misses++;
    this.updateHitRate();
    logger.debug({ key: cacheKey }, "[CachedRepo] Cache miss, fetching from source");

    const entity = await this.source.findById(id);

    // Populate cache on successful fetch
    if (entity !== null && this.config.readThrough) {
      try {
        await this.cache.set(cacheKey, entity, this.config.ttlSeconds);
        this.stats.writes++;
        logger.debug({ key: cacheKey }, "[CachedRepo] Cache populated");
      } catch (error) {
        this.stats.errors++;
        logger.warn({ error, key: cacheKey }, "[CachedRepo] Failed to populate cache");
      }
    }

    return entity;
  }

  /**
   * Find all entities (cache not used for bulk operations to prevent stale data).
   */
  async findAll(): Promise<T[]> {
    if (!this.source.findAll) {
      throw new Error("Source repository does not implement findAll");
    }
    return this.source.findAll();
  }

  /**
   * Save entity with write-through caching.
   * 1. Write to source first (source of truth)
   * 2. On success, update cache
   */
  async save(entity: T): Promise<T> {
    // Write to source first (source of truth)
    const saved = await this.source.save(entity);

    // Write-through: update cache
    if (this.config.writeThrough) {
      try {
        const id = this.config.keyGenerator(saved);
        const cacheKey = `${this.config.keyPrefix}:${id}`;
        await this.cache.set(cacheKey, saved, this.config.ttlSeconds);
        this.stats.writes++;
        logger.debug({ key: cacheKey }, "[CachedRepo] Cache updated (write-through)");
      } catch (error) {
        this.stats.errors++;
        logger.warn({ error }, "[CachedRepo] Failed to update cache on save");
      }
    }

    return saved;
  }

  /**
   * Delete entity with cache invalidation.
   * 1. Delete from source first
   * 2. On success, invalidate cache
   */
  async delete(id: K): Promise<boolean> {
    // Delete from source first
    const deleted = await this.source.delete(id);

    // Invalidate cache regardless of delete result
    try {
      const cacheKey = this.getCacheKey(id);
      await this.cache.delete(cacheKey);
      this.stats.deletes++;
      logger.debug({ key: cacheKey }, "[CachedRepo] Cache invalidated");
    } catch (error) {
      this.stats.errors++;
      logger.warn({ error, id }, "[CachedRepo] Failed to invalidate cache on delete");
    }

    return deleted;
  }

  /**
   * Invalidate cache for a specific entity.
   */
  async invalidateCache(id: K): Promise<void> {
    const cacheKey = this.getCacheKey(id);
    try {
      await this.cache.delete(cacheKey);
      this.stats.deletes++;
      logger.debug({ key: cacheKey }, "[CachedRepo] Cache manually invalidated");
    } catch (error) {
      this.stats.errors++;
      logger.warn({ error, key: cacheKey }, "[CachedRepo] Failed to invalidate cache");
    }
  }

  /**
   * Invalidate all cached entities for this repository.
   * Note: This requires pattern-based deletion which may not be efficient.
   */
  async invalidateAllCache(): Promise<void> {
    logger.warn(
      { prefix: this.config.keyPrefix },
      "[CachedRepo] invalidateAllCache called - this operation may be expensive"
    );
    // Pattern deletion would need to be implemented at the cache store level
    // For now, this is a no-op that resets stats
    this.resetCacheStats();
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
    this.stats = this.createEmptyStats();
  }

  /**
   * Check if an entity is cached.
   */
  async isCached(id: K): Promise<boolean> {
    const cacheKey = this.getCacheKey(id);
    try {
      return await this.cache.exists(cacheKey);
    } catch (error) {
      this.stats.errors++;
      logger.warn({ error, key: cacheKey }, "[CachedRepo] Failed to check cache existence");
      return false;
    }
  }

  /**
   * Force refresh from source (bypass cache on read, update cache).
   */
  async refresh(id: K): Promise<T | null> {
    const entity = await this.source.findById(id);

    if (entity !== null) {
      try {
        const cacheKey = this.getCacheKey(id);
        await this.cache.set(cacheKey, entity, this.config.ttlSeconds);
        this.stats.writes++;
        logger.debug({ key: cacheKey }, "[CachedRepo] Cache refreshed from source");
      } catch (error) {
        this.stats.errors++;
        logger.warn({ error, id }, "[CachedRepo] Failed to refresh cache");
      }
    } else {
      // Entity deleted from source, invalidate cache
      await this.invalidateCache(id);
    }

    return entity;
  }

  /**
   * Get the underlying source repository (for direct access when needed).
   */
  getSource(): IRepository<T, K> {
    return this.source;
  }

  /**
   * Get the underlying cache store (for direct access when needed).
   */
  getCache(): ICacheStore<T> {
    return this.cache;
  }
}

/**
 * Factory function to create a cached repository.
 */
export function createCachedRepository<T, K = string>(
  source: IRepository<T, K>,
  cache: ICacheStore<T>,
  config?: Partial<CacheConfig>
): ICachedRepository<T, K> {
  return new CachedRepository(source, cache, config);
}
