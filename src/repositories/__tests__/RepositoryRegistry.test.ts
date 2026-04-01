import { describe, it, expect, beforeEach, vi } from "vitest";

// Mock logger first to prevent env validation issues
vi.mock('../../utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import {
  RepositoryRegistry,
  getRepositoryRegistry,
  getMerchantRepository,
  getAuditLogRepository,
  getAnalyticsRepository,
  getOAuthRepository,
  getApiKeyRepository,
  getNotificationRepository,
} from "../RepositoryRegistry.js";
import type { IMerchantRepository } from "../interfaces/IMerchantRepository.js";
import type { IAuditLogRepository } from "../interfaces/IAuditLogRepository.js";
import type { IAnalyticsRepository } from "../interfaces/IAnalyticsRepository.js";
import type { IOAuthRepository } from "../interfaces/IOAuthRepository.js";
import type { IApiKeyRepository } from "../interfaces/IApiKeyRepository.js";
import type { INotificationRepository } from "../interfaces/INotificationRepository.js";

describe("RepositoryRegistry", () => {
  beforeEach(() => {
    RepositoryRegistry.resetInstance();
  });

  describe("Singleton Pattern", () => {
    it("returns the same instance on multiple calls", () => {
      const instance1 = RepositoryRegistry.getInstance();
      const instance2 = RepositoryRegistry.getInstance();
      expect(instance1).toBe(instance2);
    });

    it("returns a new instance after reset", () => {
      const instance1 = RepositoryRegistry.getInstance();
      RepositoryRegistry.resetInstance();
      const instance2 = RepositoryRegistry.getInstance();
      expect(instance1).not.toBe(instance2);
    });
  });

  describe("Configuration", () => {
    it("defaults to cached provider", () => {
      const registry = RepositoryRegistry.getInstance();
      const merchantRepo = registry.getMerchantRepository();
      expect(merchantRepo).toBeDefined();
    });

    it("supports prisma provider", () => {
      const registry = RepositoryRegistry.getInstance();
      registry.configure({ provider: "prisma" });
      const merchantRepo = registry.getMerchantRepository();
      expect(merchantRepo).toBeDefined();
    });

    it("supports redis provider for backwards compatibility", () => {
      const registry = RepositoryRegistry.getInstance();
      registry.configure({ provider: "redis" });
      const merchantRepo = registry.getMerchantRepository();
      expect(merchantRepo).toBeDefined();
    });

    it("clears cached repositories when reconfigured", () => {
      const registry = RepositoryRegistry.getInstance();
      const repo1 = registry.getMerchantRepository();
      registry.configure({ provider: "redis" });
      const repo2 = registry.getMerchantRepository();
      expect(repo1).not.toBe(repo2);
    });
  });

  describe("Repository Getters", () => {
    it("returns MerchantRepository", () => {
      const repo = getMerchantRepository();
      expect(repo).toBeDefined();
      expect(typeof repo.saveMerchant).toBe("function");
      expect(typeof repo.getMerchant).toBe("function");
      expect(typeof repo.deleteMerchant).toBe("function");
    });

    it("returns AuditLogRepository", () => {
      const repo = getAuditLogRepository();
      expect(repo).toBeDefined();
      expect(typeof repo.saveEntry).toBe("function");
      expect(typeof repo.getEntry).toBe("function");
    });

    it("returns AnalyticsRepository", () => {
      const repo = getAnalyticsRepository();
      expect(repo).toBeDefined();
      expect(typeof repo.getDailyStats).toBe("function");
      expect(typeof repo.saveDailyStats).toBe("function");
    });

    it("returns OAuthRepository", () => {
      const repo = getOAuthRepository();
      expect(repo).toBeDefined();
      expect(typeof repo.saveAuthCode).toBe("function");
      expect(typeof repo.getAuthCode).toBe("function");
    });

    it("returns ApiKeyRepository", () => {
      const repo = getApiKeyRepository();
      expect(repo).toBeDefined();
      expect(typeof repo.saveKey).toBe("function");
      expect(typeof repo.getKey).toBe("function");
    });

    it("returns NotificationRepository", () => {
      const repo = getNotificationRepository();
      expect(repo).toBeDefined();
      expect(typeof repo.getNotificationList).toBe("function");
      expect(typeof repo.saveNotificationList).toBe("function");
    });
  });

  describe("Dependency Injection", () => {
    it("allows injection of mock MerchantRepository", () => {
      const mockRepo: IMerchantRepository = {
        saveMerchant: vi.fn(),
        getMerchant: vi.fn().mockResolvedValue(null),
        deleteMerchant: vi.fn(),
        getLegacyMerchant: vi.fn().mockResolvedValue(null),
        saveSessionBinding: vi.fn(),
        getSessionBinding: vi.fn().mockResolvedValue(null),
        deleteSessionBinding: vi.fn(),
        scanMerchantKeys: vi.fn().mockResolvedValue({ cursor: "0", keys: [] }),
        getRawMerchantValue: vi.fn().mockResolvedValue(null),
      };

      const registry = RepositoryRegistry.getInstance();
      registry.setMerchantRepository(mockRepo);

      const repo = registry.getMerchantRepository();
      expect(repo).toBe(mockRepo);
    });

    it("allows injection of mock AuditLogRepository", () => {
      const mockRepo: IAuditLogRepository = {
        saveEntry: vi.fn(),
        addToGlobalList: vi.fn(),
        addToMerchantList: vi.fn(),
        getEntry: vi.fn().mockResolvedValue(null),
        getGlobalIdList: vi.fn().mockResolvedValue([]),
        getMerchantIdList: vi.fn().mockResolvedValue([]),
        incrementStat: vi.fn(),
        getStatValue: vi.fn().mockResolvedValue(0),
      };

      const registry = RepositoryRegistry.getInstance();
      registry.setAuditLogRepository(mockRepo);

      const repo = registry.getAuditLogRepository();
      expect(repo).toBe(mockRepo);
    });

    it("allows injection of mock AnalyticsRepository", () => {
      const mockRepo: IAnalyticsRepository = {
        getDailyStats: vi.fn().mockResolvedValue(null),
        saveDailyStats: vi.fn(),
        getAgentStats: vi.fn().mockResolvedValue(null),
        saveAgentStats: vi.fn(),
        getProductStats: vi.fn().mockResolvedValue(null),
        saveProductStats: vi.fn(),
        getLifecycle: vi.fn().mockResolvedValue(null),
        saveLifecycle: vi.fn(),
        getLifecycleIndex: vi.fn().mockResolvedValue([]),
        addToLifecycleIndex: vi.fn(),
      };

      const registry = RepositoryRegistry.getInstance();
      registry.setAnalyticsRepository(mockRepo);

      const repo = registry.getAnalyticsRepository();
      expect(repo).toBe(mockRepo);
    });

    it("allows injection of mock OAuthRepository", () => {
      const mockRepo: IOAuthRepository = {
        saveAuthCode: vi.fn(),
        getAuthCode: vi.fn().mockResolvedValue(null),
        deleteAuthCode: vi.fn(),
        saveAccessToken: vi.fn(),
        getAccessToken: vi.fn().mockResolvedValue(null),
        deleteAccessToken: vi.fn(),
        savePendingSession: vi.fn(),
        getPendingSession: vi.fn().mockResolvedValue(null),
        deletePendingSession: vi.fn(),
      };

      const registry = RepositoryRegistry.getInstance();
      registry.setOAuthRepository(mockRepo);

      const repo = registry.getOAuthRepository();
      expect(repo).toBe(mockRepo);
    });

    it("allows injection of mock ApiKeyRepository", () => {
      const mockRepo: IApiKeyRepository = {
        saveKey: vi.fn(),
        getKey: vi.fn().mockResolvedValue(null),
        getMerchantKeyIds: vi.fn().mockResolvedValue([]),
        addKeyToMerchantList: vi.fn(),
        saveKeyLookup: vi.fn(),
        getKeyLookup: vi.fn().mockResolvedValue(null),
        getUsage: vi.fn().mockResolvedValue([]),
        saveUsage: vi.fn(),
      };

      const registry = RepositoryRegistry.getInstance();
      registry.setApiKeyRepository(mockRepo);

      const repo = registry.getApiKeyRepository();
      expect(repo).toBe(mockRepo);
    });

    it("allows injection of mock NotificationRepository", () => {
      const mockRepo: INotificationRepository = {
        getNotificationList: vi.fn().mockResolvedValue(null),
        saveNotificationList: vi.fn(),
      };

      const registry = RepositoryRegistry.getInstance();
      registry.setNotificationRepository(mockRepo);

      const repo = registry.getNotificationRepository();
      expect(repo).toBe(mockRepo);
    });
  });

  describe("Caching", () => {
    it("caches repository instances", () => {
      const registry = RepositoryRegistry.getInstance();
      const repo1 = registry.getMerchantRepository();
      const repo2 = registry.getMerchantRepository();
      expect(repo1).toBe(repo2);
    });

    it("caches each repository type independently", () => {
      const registry = RepositoryRegistry.getInstance();
      const merchantRepo1 = registry.getMerchantRepository();
      const auditRepo = registry.getAuditLogRepository();
      const merchantRepo2 = registry.getMerchantRepository();

      expect(merchantRepo1).toBe(merchantRepo2);
      expect(merchantRepo1).not.toBe(auditRepo);
    });
  });

  describe("Shorthand Accessors", () => {
    it("getRepositoryRegistry returns singleton", () => {
      const registry1 = getRepositoryRegistry();
      const registry2 = RepositoryRegistry.getInstance();
      expect(registry1).toBe(registry2);
    });
  });
});
