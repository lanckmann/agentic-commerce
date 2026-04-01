/**
 * Core Repository Module
 * 
 * Exports the unified repository architecture components:
 * - Types and interfaces
 * - CachedRepository decorator
 * - Cache store implementations
 */

// Types
export type {
  IRepository,
  ICachedRepository,
  ICacheStore,
  CacheConfig,
  CacheStats,
  RepositoryProvider,
  RepositoryRegistryConfig,
} from "./types.js";

// CachedRepository
export { CachedRepository, createCachedRepository } from "./CachedRepository.js";

// Cache stores
export { RedisCacheStore, InMemoryCacheStore } from "./RedisCacheStore.js";
