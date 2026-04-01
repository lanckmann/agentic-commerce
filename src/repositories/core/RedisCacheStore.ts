/**
 * RedisCacheStore - Redis implementation of ICacheStore
 * 
 * Adapts the existing RedisStore to the ICacheStore interface
 * for use with CachedRepository.
 */

import { RedisStore } from "../../cache/redisClient.js";
import type { ICacheStore } from "./types.js";

/**
 * Redis-backed cache store for use with CachedRepository.
 * 
 * @template T - The type of entities being cached
 * 
 * @example
 * ```typescript
 * const cacheStore = new RedisCacheStore<MerchantRecord>("merchant", 1800);
 * await cacheStore.set("example.myshopify.com", merchantRecord);
 * const cached = await cacheStore.get("example.myshopify.com");
 * ```
 */
export class RedisCacheStore<T> implements ICacheStore<T> {
  private readonly store: RedisStore<T>;
  private readonly defaultTtl: number;

  constructor(prefix: string, defaultTtlSeconds: number = 3600) {
    this.store = new RedisStore<T>(prefix, defaultTtlSeconds);
    this.defaultTtl = defaultTtlSeconds;
  }

  async get(key: string): Promise<T | null> {
    return this.store.get(key);
  }

  async set(key: string, value: T, ttlSeconds?: number): Promise<void> {
    await this.store.set(key, value, ttlSeconds ?? this.defaultTtl);
  }

  async delete(key: string): Promise<boolean> {
    return this.store.delete(key);
  }

  async exists(key: string): Promise<boolean> {
    return this.store.exists(key);
  }

  /**
   * Multi-get for batch operations.
   * Note: This is a convenience wrapper that makes individual calls.
   * For true multi-get, we'd need to use Redis MGET directly.
   */
  async mget(keys: string[]): Promise<(T | null)[]> {
    return Promise.all(keys.map((key) => this.get(key)));
  }

  /**
   * Multi-set for batch operations.
   * Note: This is a convenience wrapper that makes individual calls.
   * For true multi-set, we'd need to use Redis pipeline.
   */
  async mset(entries: Array<{ key: string; value: T; ttl?: number }>): Promise<void> {
    await Promise.all(
      entries.map(({ key, value, ttl }) => this.set(key, value, ttl))
    );
  }
}

/**
 * In-memory cache store for testing purposes.
 * Mimics Redis behavior with TTL support.
 */
export class InMemoryCacheStore<T> implements ICacheStore<T> {
  private cache: Map<string, { value: T; expiresAt: number }> = new Map();
  private readonly defaultTtl: number;

  constructor(defaultTtlSeconds: number = 3600) {
    this.defaultTtl = defaultTtlSeconds;
  }

  async get(key: string): Promise<T | null> {
    const entry = this.cache.get(key);
    if (!entry) return null;

    // Check TTL
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }

    return entry.value;
  }

  async set(key: string, value: T, ttlSeconds?: number): Promise<void> {
    const ttl = ttlSeconds ?? this.defaultTtl;
    this.cache.set(key, {
      value,
      expiresAt: Date.now() + ttl * 1000,
    });
  }

  async delete(key: string): Promise<boolean> {
    return this.cache.delete(key);
  }

  async exists(key: string): Promise<boolean> {
    const entry = this.cache.get(key);
    if (!entry) return false;

    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return false;
    }

    return true;
  }

  async mget(keys: string[]): Promise<(T | null)[]> {
    return Promise.all(keys.map((key) => this.get(key)));
  }

  async mset(entries: Array<{ key: string; value: T; ttl?: number }>): Promise<void> {
    await Promise.all(
      entries.map(({ key, value, ttl }) => this.set(key, value, ttl))
    );
  }

  /**
   * Clear all entries (useful for testing).
   */
  clear(): void {
    this.cache.clear();
  }

  /**
   * Get the number of cached entries.
   */
  size(): number {
    return this.cache.size;
  }
}
