/**
 * Redis Fallback Utility
 *
 * Provides a wrapper function that implements a graceful fallback when Redis
 * is unavailable. The pattern is: try cache first, on miss call fetchFn, cache result.
 * If Redis is unavailable, skip caching and call fetchFn directly.
 */

import { getRedisClient } from "../cache/redisClient.js";
import { logger } from "../utils/logger.js";

/**
 * Execute a function with Redis caching fallback
 *
 * @param cacheKey - The Redis key to use for caching
 * @param ttl - Time-to-live for the cached value (in seconds)
 * @param fetchFn - Async function to call if cache misses or Redis is unavailable
 * @returns The cached or freshly fetched value
 *
 * @example
 * const data = await withRedisFallback(
 *   'products:123',
 *   3600,
 *   () => fetchProductFromAPI(123)
 * );
 */
export async function withRedisFallback<T>(
  cacheKey: string,
  ttl: number,
  fetchFn: () => Promise<T>
): Promise<T> {
  try {
    // Try to get from cache first
    const client = getRedisClient();
    const cached = await client.get(cacheKey);
    if (cached) {
      try {
        return JSON.parse(cached) as T;
      } catch (parseError) {
        logger.warn(
          { error: parseError, cacheKey },
          "[RedisFallback] Failed to parse cached value"
        );
        // Continue to fetch fresh data
      }
    }
  } catch (error) {
    // Redis connection error - log and continue
    logger.warn(
      { error, cacheKey },
      "[RedisFallback] Redis unavailable, skipping cache lookup"
    );
    // Fall through to fetch fresh data
  }

  // Fetch fresh data
  const result = await fetchFn();

  // Try to cache the result, but don't fail if Redis is down
  try {
    const client = getRedisClient();
    await client.setex(cacheKey, ttl, JSON.stringify(result));
  } catch (error) {
    logger.warn(
      { error, cacheKey },
      "[RedisFallback] Failed to cache result, Redis may be unavailable"
    );
    // Don't throw - we got the data from the source, that's what matters
  }

  return result;
}
