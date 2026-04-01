/**
 * CachedMerchantRepository Unit Tests
 * 
 * Tests for the MerchantRepository with Prisma + Redis caching.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import type { MerchantRecord, SessionMerchantBinding } from "../interfaces/IMerchantRepository.js";

// ── Mock dependencies ────────────────────────────────────────────────────────

// Mock Prisma client
const mockPrismaFindUnique = vi.fn();
const mockPrismaUpsert = vi.fn();
const mockPrismaDelete = vi.fn();
const mockPrismaFindMany = vi.fn();
const mockPrismaUpdate = vi.fn();

vi.mock("../../database/prismaClient.js", () => ({
  prisma: {
    merchant: {
      findUnique: (...args: unknown[]) => mockPrismaFindUnique(...args),
      upsert: (...args: unknown[]) => mockPrismaUpsert(...args),
      delete: (...args: unknown[]) => mockPrismaDelete(...args),
      findMany: (...args: unknown[]) => mockPrismaFindMany(...args),
      update: (...args: unknown[]) => mockPrismaUpdate(...args),
    },
  },
}));

// Mock encryption
vi.mock("../../lib/encryption.js", () => ({
  encrypt: (value: string) => `encrypted:${value}`,
  decrypt: (value: string) => value.replace("encrypted:", ""),
}));

// Mock logger
vi.mock("../../utils/logger.js", () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock Redis stores
const mockCacheGet = vi.fn();
const mockCacheSet = vi.fn();
const mockCacheDelete = vi.fn();
const mockCacheExists = vi.fn();

vi.mock("../core/RedisCacheStore.js", () => ({
  RedisCacheStore: vi.fn().mockImplementation(function(this: Record<string, unknown>) {
    this.get = mockCacheGet;
    this.set = mockCacheSet;
    this.delete = mockCacheDelete;
    this.exists = mockCacheExists;
  }),
}));

const mockSessionGet = vi.fn();
const mockSessionSet = vi.fn();
const mockSessionDelete = vi.fn();

vi.mock("../../cache/redisClient.js", () => ({
  RedisStore: vi.fn().mockImplementation(function(this: Record<string, unknown>) {
    this.get = mockSessionGet;
    this.set = mockSessionSet;
    this.delete = mockSessionDelete;
  }),
}));

// Import after mocks are set up
import { CachedMerchantRepository } from "../cached/CachedMerchantRepository.js";

// ── Test fixtures ────────────────────────────────────────────────────────────

const testMerchantRecord: MerchantRecord = {
  credentials: {
    storeDomain: "test-store.myshopify.com",
    accessToken: "test-access-token",
    storefrontAccessToken: "test-storefront-token",
    apiVersion: "2024-01",
  },
  authorizedAgentIds: ["agent-1", "agent-2"],
  enabled: true,
  registeredAt: "2024-01-01T00:00:00.000Z",
};

const testPrismaMerchant = {
  id: "merchant-123",
  storeDomain: "test-store.myshopify.com",
  encryptedAccessToken: "encrypted:test-access-token",
  encryptedStorefrontToken: "encrypted:test-storefront-token",
  apiVersion: "2024-01",
  authorizedAgentIds: ["agent-1", "agent-2"],
  enabled: true,
  billingPlan: "free",
  billingStatus: "active",
  registeredAt: new Date("2024-01-01T00:00:00.000Z"),
  updatedAt: new Date("2024-01-01T00:00:00.000Z"),
};

const testSessionBinding: SessionMerchantBinding = {
  sessionId: "session-123",
  authorizedMerchants: ["test-store.myshopify.com"],
  agentId: "agent-1",
  boundAt: "2024-01-01T00:00:00.000Z",
};

// ── Tests ────────────────────────────────────────────────────────────────────

describe("CachedMerchantRepository", () => {
  let repo: CachedMerchantRepository;

  beforeEach(() => {
    vi.clearAllMocks();
    repo = new CachedMerchantRepository();
  });

  describe("getMerchant - Read-through caching", () => {
    it("should return cached merchant on cache hit", async () => {
      // Arrange
      mockCacheGet.mockResolvedValue(testMerchantRecord);

      // Act
      const result = await repo.getMerchant("test-store.myshopify.com");

      // Assert
      expect(result).toEqual(testMerchantRecord);
      expect(mockCacheGet).toHaveBeenCalledWith("test-store.myshopify.com");
      expect(mockPrismaFindUnique).not.toHaveBeenCalled();
    });

    it("should fetch from Prisma and cache on cache miss", async () => {
      // Arrange
      mockCacheGet.mockResolvedValue(null);
      mockPrismaFindUnique.mockResolvedValue(testPrismaMerchant);
      mockCacheSet.mockResolvedValue(undefined);

      // Act
      const result = await repo.getMerchant("test-store.myshopify.com");

      // Assert
      expect(result).not.toBeNull();
      expect(result?.credentials.storeDomain).toBe("test-store.myshopify.com");
      expect(mockPrismaFindUnique).toHaveBeenCalled();
      expect(mockCacheSet).toHaveBeenCalled();
    });

    it("should return null when merchant not found", async () => {
      // Arrange
      mockCacheGet.mockResolvedValue(null);
      mockPrismaFindUnique.mockResolvedValue(null);

      // Act
      const result = await repo.getMerchant("non-existent.myshopify.com");

      // Assert
      expect(result).toBeNull();
      expect(mockCacheSet).not.toHaveBeenCalled();
    });

    it("should fall back to Prisma when cache read fails", async () => {
      // Arrange
      mockCacheGet.mockRejectedValue(new Error("Redis error"));
      mockPrismaFindUnique.mockResolvedValue(testPrismaMerchant);

      // Act
      const result = await repo.getMerchant("test-store.myshopify.com");

      // Assert
      expect(result).not.toBeNull();
      expect(mockPrismaFindUnique).toHaveBeenCalled();
    });
  });

  describe("saveMerchant - Write-through caching", () => {
    it("should save to Prisma first then update cache", async () => {
      // Arrange
      mockPrismaUpsert.mockResolvedValue(testPrismaMerchant);
      mockCacheSet.mockResolvedValue(undefined);

      // Act
      await repo.saveMerchant("test-store.myshopify.com", testMerchantRecord);

      // Assert
      expect(mockPrismaUpsert).toHaveBeenCalled();
      expect(mockCacheSet).toHaveBeenCalled();
    });

    it("should still save to Prisma when cache update fails", async () => {
      // Arrange
      mockPrismaUpsert.mockResolvedValue(testPrismaMerchant);
      mockCacheSet.mockRejectedValue(new Error("Redis error"));

      // Act - should not throw
      await expect(
        repo.saveMerchant("test-store.myshopify.com", testMerchantRecord)
      ).resolves.not.toThrow();

      // Assert
      expect(mockPrismaUpsert).toHaveBeenCalled();
    });
  });

  describe("deleteMerchant - Cache invalidation", () => {
    it("should delete from Prisma and invalidate cache", async () => {
      // Arrange
      mockPrismaDelete.mockResolvedValue(testPrismaMerchant);
      mockCacheDelete.mockResolvedValue(true);

      // Act
      await repo.deleteMerchant("test-store.myshopify.com");

      // Assert
      expect(mockPrismaDelete).toHaveBeenCalled();
      expect(mockCacheDelete).toHaveBeenCalled();
    });

    it("should still invalidate cache when Prisma delete fails", async () => {
      // Arrange
      mockPrismaDelete.mockRejectedValue(new Error("Not found"));
      mockCacheDelete.mockResolvedValue(true);

      // Act - should not throw
      await expect(
        repo.deleteMerchant("test-store.myshopify.com")
      ).resolves.not.toThrow();

      // Assert
      expect(mockCacheDelete).toHaveBeenCalled();
    });
  });

  describe("Session bindings - Redis only", () => {
    it("should save session binding to Redis", async () => {
      // Arrange
      mockSessionSet.mockResolvedValue(undefined);

      // Act
      await repo.saveSessionBinding("session-123", testSessionBinding);

      // Assert
      expect(mockSessionSet).toHaveBeenCalledWith("session-123", testSessionBinding);
    });

    it("should get session binding from Redis", async () => {
      // Arrange
      mockSessionGet.mockResolvedValue(testSessionBinding);

      // Act
      const result = await repo.getSessionBinding("session-123");

      // Assert
      expect(result).toEqual(testSessionBinding);
      expect(mockSessionGet).toHaveBeenCalledWith("session-123");
    });

    it("should delete session binding from Redis", async () => {
      // Arrange
      mockSessionDelete.mockResolvedValue(true);

      // Act
      await repo.deleteSessionBinding("session-123");

      // Assert
      expect(mockSessionDelete).toHaveBeenCalledWith("session-123");
    });
  });

  describe("Cache management", () => {
    it("should invalidate cache for specific merchant", async () => {
      // Arrange
      mockCacheDelete.mockResolvedValue(true);

      // Act
      await repo.invalidateCache("test-store.myshopify.com");

      // Assert
      expect(mockCacheDelete).toHaveBeenCalledWith("test-store.myshopify.com");
    });

    it("should refresh merchant from Prisma", async () => {
      // Arrange
      mockPrismaFindUnique.mockResolvedValue(testPrismaMerchant);
      mockCacheSet.mockResolvedValue(undefined);

      // Act
      const result = await repo.refresh("test-store.myshopify.com");

      // Assert
      expect(result).not.toBeNull();
      expect(mockPrismaFindUnique).toHaveBeenCalled();
      expect(mockCacheSet).toHaveBeenCalled();
    });

    it("should check if merchant is cached", async () => {
      // Arrange
      mockCacheExists.mockResolvedValue(true);

      // Act
      const result = await repo.isCached("test-store.myshopify.com");

      // Assert
      expect(result).toBe(true);
      expect(mockCacheExists).toHaveBeenCalledWith("test-store.myshopify.com");
    });

    it("should track and return cache statistics", async () => {
      // Arrange
      mockCacheGet.mockResolvedValue(testMerchantRecord);

      // Act
      await repo.getMerchant("test-1.myshopify.com");
      await repo.getMerchant("test-2.myshopify.com");
      const stats = repo.getCacheStats();

      // Assert
      expect(stats.hits).toBe(2);
      expect(stats.hitRate).toBe(1);
    });

    it("should reset cache statistics", () => {
      // Act
      repo.resetCacheStats();
      const stats = repo.getCacheStats();

      // Assert
      expect(stats.hits).toBe(0);
      expect(stats.misses).toBe(0);
      expect(stats.writes).toBe(0);
      expect(stats.deletes).toBe(0);
      expect(stats.errors).toBe(0);
      expect(stats.hitRate).toBe(0);
    });
  });

  describe("Extended methods", () => {
    it("should list all merchants without caching", async () => {
      // Arrange
      mockPrismaFindMany.mockResolvedValue([testPrismaMerchant]);

      // Act
      const result = await repo.listAllMerchants();

      // Assert
      expect(result).toHaveLength(1);
      expect(mockPrismaFindMany).toHaveBeenCalled();
    });

    it("should update merchant enabled status with cache invalidation", async () => {
      // Arrange
      mockPrismaUpdate.mockResolvedValue(testPrismaMerchant);
      mockCacheDelete.mockResolvedValue(true);

      // Act
      const result = await repo.setMerchantEnabled("test-store.myshopify.com", false);

      // Assert
      expect(result).toBe(true);
      expect(mockPrismaUpdate).toHaveBeenCalled();
      expect(mockCacheDelete).toHaveBeenCalled();
    });

    it("should get merchant ID", async () => {
      // Arrange
      mockPrismaFindUnique.mockResolvedValue({ id: "merchant-123" });

      // Act
      const result = await repo.getMerchantId("test-store.myshopify.com");

      // Assert
      expect(result).toBe("merchant-123");
    });
  });
});
