/**
 * Repository Registry
 * 
 * Simple factory/registry for dependency injection without heavy DI frameworks.
 * 
 * Architecture (Unified):
 *   - "cached" (default): Prisma (PostgreSQL) as source of truth + Redis cache
 *   - "redis": Redis-only (legacy, for backwards compatibility)
 *   - "prisma": Prisma-only (no caching, for testing/debugging)
 * 
 * Usage:
 *   const registry = RepositoryRegistry.getInstance();
 *   const merchantRepo = registry.getMerchantRepository();
 * 
 * For testing, you can override with mock implementations:
 *   registry.setMerchantRepository(mockMerchantRepo);
 */

import type { IMerchantRepository } from "./interfaces/IMerchantRepository.js";
import type { IAuditLogRepository } from "./interfaces/IAuditLogRepository.js";
import type { IAnalyticsRepository } from "./interfaces/IAnalyticsRepository.js";
import type { IOAuthRepository } from "./interfaces/IOAuthRepository.js";
import type { IApiKeyRepository } from "./interfaces/IApiKeyRepository.js";
import type { INotificationRepository } from "./interfaces/INotificationRepository.js";

// Legacy Redis implementations (for backwards compatibility)
import { RedisMerchantRepository } from "./redis/RedisMerchantRepository.js";
import { RedisAuditLogRepository } from "./redis/RedisAuditLogRepository.js";
import { RedisAnalyticsRepository } from "./redis/RedisAnalyticsRepository.js";
import { RedisOAuthRepository } from "./redis/RedisOAuthRepository.js";
import { RedisApiKeyRepository } from "./redis/RedisApiKeyRepository.js";
import { RedisNotificationRepository } from "./redis/RedisNotificationRepository.js";

// Cached implementations (Prisma + Redis cache)
import { CachedMerchantRepository } from "./cached/CachedMerchantRepository.js";
import { CachedAuditLogRepository } from "./cached/CachedAuditLogRepository.js";

// Prisma-only implementations
import { PrismaMerchantRepository } from "./prisma/PrismaMerchantRepository.js";
import { PrismaAuditLogRepository } from "./prisma/PrismaAuditLogRepository.js";

export type RepositoryProvider = "cached" | "redis" | "prisma";

export interface RepositoryConfig {
  provider: RepositoryProvider;
}

export class RepositoryRegistry {
  private static instance: RepositoryRegistry | null = null;

  private merchantRepository: IMerchantRepository | null = null;
  private auditLogRepository: IAuditLogRepository | null = null;
  private analyticsRepository: IAnalyticsRepository | null = null;
  private oauthRepository: IOAuthRepository | null = null;
  private apiKeyRepository: IApiKeyRepository | null = null;
  private notificationRepository: INotificationRepository | null = null;

  private provider: RepositoryProvider = "cached";

  private constructor() {}

  static getInstance(): RepositoryRegistry {
    if (!RepositoryRegistry.instance) {
      RepositoryRegistry.instance = new RepositoryRegistry();
    }
    return RepositoryRegistry.instance;
  }

  /**
   * Reset the singleton instance (useful for testing)
   */
  static resetInstance(): void {
    RepositoryRegistry.instance = null;
  }

  /**
   * Configure the registry to use a specific provider.
   * Must be called before getting any repositories.
   */
  configure(config: RepositoryConfig): void {
    this.provider = config.provider;
    // Clear cached instances so they're recreated with new provider
    this.merchantRepository = null;
    this.auditLogRepository = null;
    this.analyticsRepository = null;
    this.oauthRepository = null;
    this.apiKeyRepository = null;
    this.notificationRepository = null;
  }

  // ── Merchant Repository ─────────────────────────────────────────────────────

  getMerchantRepository(): IMerchantRepository {
    if (!this.merchantRepository) {
      this.merchantRepository = this.createMerchantRepository();
    }
    return this.merchantRepository;
  }

  setMerchantRepository(repo: IMerchantRepository): void {
    this.merchantRepository = repo;
  }

  private createMerchantRepository(): IMerchantRepository {
    switch (this.provider) {
      case "cached":
        return new CachedMerchantRepository();
      case "prisma":
        return new PrismaMerchantRepository();
      case "redis":
        return new RedisMerchantRepository();
      default:
        return new CachedMerchantRepository();
    }
  }

  // ── Audit Log Repository ────────────────────────────────────────────────────

  getAuditLogRepository(): IAuditLogRepository {
    if (!this.auditLogRepository) {
      this.auditLogRepository = this.createAuditLogRepository();
    }
    return this.auditLogRepository;
  }

  setAuditLogRepository(repo: IAuditLogRepository): void {
    this.auditLogRepository = repo;
  }

  private createAuditLogRepository(): IAuditLogRepository {
    switch (this.provider) {
      case "cached":
        return new CachedAuditLogRepository();
      case "prisma":
        return new PrismaAuditLogRepository();
      case "redis":
      default:
        return new RedisAuditLogRepository();
    }
  }

  // ── Analytics Repository ────────────────────────────────────────────────────

  getAnalyticsRepository(): IAnalyticsRepository {
    if (!this.analyticsRepository) {
      this.analyticsRepository = this.createAnalyticsRepository();
    }
    return this.analyticsRepository;
  }

  setAnalyticsRepository(repo: IAnalyticsRepository): void {
    this.analyticsRepository = repo;
  }

  private createAnalyticsRepository(): IAnalyticsRepository {
    switch (this.provider) {
      case "cached":
      case "prisma":
      case "redis":
      default:
        // Analytics use Redis for now (will migrate to Prisma later)
        return new RedisAnalyticsRepository();
    }
  }

  // ── OAuth Repository ────────────────────────────────────────────────────────

  getOAuthRepository(): IOAuthRepository {
    if (!this.oauthRepository) {
      this.oauthRepository = this.createOAuthRepository();
    }
    return this.oauthRepository;
  }

  setOAuthRepository(repo: IOAuthRepository): void {
    this.oauthRepository = repo;
  }

  private createOAuthRepository(): IOAuthRepository {
    switch (this.provider) {
      case "cached":
      case "prisma":
      case "redis":
      default:
        // OAuth uses Redis for now (will migrate to Prisma later)
        return new RedisOAuthRepository();
    }
  }

  // ── API Key Repository ──────────────────────────────────────────────────────

  getApiKeyRepository(): IApiKeyRepository {
    if (!this.apiKeyRepository) {
      this.apiKeyRepository = this.createApiKeyRepository();
    }
    return this.apiKeyRepository;
  }

  setApiKeyRepository(repo: IApiKeyRepository): void {
    this.apiKeyRepository = repo;
  }

  private createApiKeyRepository(): IApiKeyRepository {
    switch (this.provider) {
      case "cached":
      case "prisma":
      case "redis":
      default:
        // API keys use Redis for now (will migrate to Prisma later)
        return new RedisApiKeyRepository();
    }
  }

  // ── Notification Repository ─────────────────────────────────────────────────

  getNotificationRepository(): INotificationRepository {
    if (!this.notificationRepository) {
      this.notificationRepository = this.createNotificationRepository();
    }
    return this.notificationRepository;
  }

  setNotificationRepository(repo: INotificationRepository): void {
    this.notificationRepository = repo;
  }

  private createNotificationRepository(): INotificationRepository {
    switch (this.provider) {
      case "cached":
      case "prisma":
      case "redis":
      default:
        // Notifications use Redis for now (will migrate to Prisma later)
        return new RedisNotificationRepository();
    }
  }
}

// ── Convenience getters ───────────────────────────────────────────────────────

/**
 * Get the singleton registry instance.
 */
export function getRepositoryRegistry(): RepositoryRegistry {
  return RepositoryRegistry.getInstance();
}

/**
 * Shorthand accessors for common usage patterns.
 */
export function getMerchantRepository(): IMerchantRepository {
  return RepositoryRegistry.getInstance().getMerchantRepository();
}

export function getAuditLogRepository(): IAuditLogRepository {
  return RepositoryRegistry.getInstance().getAuditLogRepository();
}

export function getAnalyticsRepository(): IAnalyticsRepository {
  return RepositoryRegistry.getInstance().getAnalyticsRepository();
}

export function getOAuthRepository(): IOAuthRepository {
  return RepositoryRegistry.getInstance().getOAuthRepository();
}

export function getApiKeyRepository(): IApiKeyRepository {
  return RepositoryRegistry.getInstance().getApiKeyRepository();
}

export function getNotificationRepository(): INotificationRepository {
  return RepositoryRegistry.getInstance().getNotificationRepository();
}
