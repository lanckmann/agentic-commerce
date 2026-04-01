/**
 * Repository Layer - Main Entry Point
 * 
 * Unified Repository Architecture:
 *   - Prisma (PostgreSQL) = Source of Truth
 *   - Redis = Transparent Cache Layer (write-through)
 * 
 * Structure:
 *   - interfaces/  → Contract definitions (IMerchantRepository, etc.)
 *   - core/        → CachedRepository<T> pattern, cache stores, types
 *   - prisma/      → Prisma implementations (source of truth)
 *   - cached/      → Cached implementations (Prisma + Redis)
 *   - redis/       → Legacy Redis-only implementations (backwards compat)
 *   - RepositoryRegistry → Factory/DI container
 * 
 * Usage:
 *   const repo = getMerchantRepository(); // Returns CachedMerchantRepository by default
 *   const merchant = await repo.getMerchant("example.myshopify.com");
 */

// Interfaces
export * from "./interfaces/index.js";

// Core - CachedRepository pattern
export * from "./core/index.js";

// Prisma implementations (source of truth)
export * from "./prisma/index.js";

// Cached implementations (Prisma + Redis cache) - RECOMMENDED
export * from "./cached/index.js";

// Legacy Redis implementations (for backwards compatibility)
export * from "./redis/index.js";

// Registry/Factory
export {
  RepositoryRegistry,
  getRepositoryRegistry,
  getMerchantRepository,
  getAuditLogRepository,
  getAnalyticsRepository,
  getOAuthRepository,
  getApiKeyRepository,
  getNotificationRepository,
  type RepositoryProvider,
  type RepositoryConfig,
} from "./RepositoryRegistry.js";
