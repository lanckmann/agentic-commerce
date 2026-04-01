/**
 * Core Repository Types
 * 
 * Base types and interfaces for the unified repository architecture.
 * Prisma = source of truth, Redis = transparent cache layer with write-through.
 */

/**
 * Base repository interface with standard CRUD operations.
 * All domain repositories should extend this interface.
 */
export interface IRepository<T, K = string> {
  findById(id: K): Promise<T | null>;
  findAll?(): Promise<T[]>;
  save(entity: T): Promise<T>;
  delete(id: K): Promise<boolean>;
}

/**
 * Cache configuration for a repository.
 */
export interface CacheConfig {
  /** TTL in seconds for cached entities */
  ttlSeconds: number;
  /** Prefix for cache keys (e.g., "merchant", "audit") */
  keyPrefix: string;
  /** Whether to enable write-through caching (default: true) */
  writeThrough?: boolean;
  /** Whether to enable read-through caching (default: true) */
  readThrough?: boolean;
  /** Optional function to generate cache key from entity */
  keyGenerator?: (entity: unknown) => string;
}

/**
 * Cache statistics for monitoring and debugging.
 */
export interface CacheStats {
  hits: number;
  misses: number;
  writes: number;
  deletes: number;
  errors: number;
  hitRate: number;
}

/**
 * Cache store interface - abstraction over Redis operations.
 * This allows for easy testing and potential swap of cache implementations.
 */
export interface ICacheStore<T> {
  get(key: string): Promise<T | null>;
  set(key: string, value: T, ttlSeconds?: number): Promise<void>;
  delete(key: string): Promise<boolean>;
  exists(key: string): Promise<boolean>;
  /** Multi-get for batch operations */
  mget?(keys: string[]): Promise<(T | null)[]>;
  /** Multi-set for batch operations */
  mset?(entries: Array<{ key: string; value: T; ttl?: number }>): Promise<void>;
}

/**
 * Extended repository interface with cache awareness.
 * Provides methods to interact with the cache layer directly.
 */
export interface ICachedRepository<T, K = string> extends IRepository<T, K> {
  /** Invalidate cache for a specific entity */
  invalidateCache(id: K): Promise<void>;
  /** Invalidate all cached entities for this repository */
  invalidateAllCache(): Promise<void>;
  /** Get cache statistics */
  getCacheStats(): CacheStats;
  /** Reset cache statistics */
  resetCacheStats(): void;
  /** Check if an entity is cached */
  isCached(id: K): Promise<boolean>;
  /** Force refresh from source (bypass cache on read, update cache) */
  refresh(id: K): Promise<T | null>;
}

/**
 * Repository provider type for factory pattern.
 */
export type RepositoryProvider = "prisma" | "cached";

/**
 * Configuration for the repository registry.
 */
export interface RepositoryRegistryConfig {
  /** Default provider for all repositories */
  provider: RepositoryProvider;
  /** Default cache TTL in seconds */
  defaultCacheTtl: number;
  /** Whether caching is enabled globally */
  cacheEnabled: boolean;
}
