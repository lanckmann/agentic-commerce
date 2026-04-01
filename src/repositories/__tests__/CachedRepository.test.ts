/**
 * CachedRepository Unit Tests
 * 
 * Tests for the CachedRepository<T> pattern:
 * - Read-through caching (cache miss → fetch from source → populate cache)
 * - Write-through caching (write to source → update cache)
 * - Cache invalidation on delete
 * - Cache statistics tracking
 * - Error handling and fallback behavior
 */

import { describe, it, expect, beforeEach } from "vitest";
import { CachedRepository, createCachedRepository } from "../core/CachedRepository.js";
import { InMemoryCacheStore } from "../core/RedisCacheStore.js";
import type { IRepository, ICacheStore } from "../core/types.js";

// ── Test fixtures ────────────────────────────────────────────────────────────

interface TestEntity {
  id: string;
  name: string;
  value: number;
}

/**
 * Mock repository implementation for testing.
 */
class MockSourceRepository implements IRepository<TestEntity, string> {
  private data: Map<string, TestEntity> = new Map();
  public findByIdCalls = 0;
  public saveCalls = 0;
  public deleteCalls = 0;

  async findById(id: string): Promise<TestEntity | null> {
    this.findByIdCalls++;
    return this.data.get(id) || null;
  }

  async findAll(): Promise<TestEntity[]> {
    return Array.from(this.data.values());
  }

  async save(entity: TestEntity): Promise<TestEntity> {
    this.saveCalls++;
    this.data.set(entity.id, entity);
    return entity;
  }

  async delete(id: string): Promise<boolean> {
    this.deleteCalls++;
    return this.data.delete(id);
  }

  // Helper to seed data
  seed(entity: TestEntity): void {
    this.data.set(entity.id, entity);
  }

  reset(): void {
    this.data.clear();
    this.findByIdCalls = 0;
    this.saveCalls = 0;
    this.deleteCalls = 0;
  }
}

/**
 * Mock cache store that can simulate errors.
 */
class MockCacheStore implements ICacheStore<TestEntity> {
  private cache: Map<string, TestEntity> = new Map();
  public getCalls = 0;
  public setCalls = 0;
  public deleteCalls = 0;
  public shouldError = false;

  async get(key: string): Promise<TestEntity | null> {
    this.getCalls++;
    if (this.shouldError) throw new Error("Cache read error");
    return this.cache.get(key) || null;
  }

  async set(key: string, value: TestEntity): Promise<void> {
    this.setCalls++;
    if (this.shouldError) throw new Error("Cache write error");
    this.cache.set(key, value);
  }

  async delete(key: string): Promise<boolean> {
    this.deleteCalls++;
    if (this.shouldError) throw new Error("Cache delete error");
    return this.cache.delete(key);
  }

  async exists(key: string): Promise<boolean> {
    if (this.shouldError) throw new Error("Cache exists error");
    return this.cache.has(key);
  }

  reset(): void {
    this.cache.clear();
    this.getCalls = 0;
    this.setCalls = 0;
    this.deleteCalls = 0;
    this.shouldError = false;
  }
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe("CachedRepository", () => {
  let sourceRepo: MockSourceRepository;
  let cacheStore: MockCacheStore;
  let cachedRepo: CachedRepository<TestEntity, string>;

  const testEntity: TestEntity = {
    id: "test-1",
    name: "Test Entity",
    value: 42,
  };

  beforeEach(() => {
    sourceRepo = new MockSourceRepository();
    cacheStore = new MockCacheStore();
    cachedRepo = new CachedRepository(sourceRepo, cacheStore, {
      keyPrefix: "test",
      ttlSeconds: 3600,
    });
  });

  describe("findById - Read-through caching", () => {
    it("should return cached value on cache hit", async () => {
      // Arrange: populate cache directly
      await cacheStore.set("test:test-1", testEntity);

      // Act
      const result = await cachedRepo.findById("test-1");

      // Assert
      expect(result).toEqual(testEntity);
      expect(cacheStore.getCalls).toBe(1);
      expect(sourceRepo.findByIdCalls).toBe(0); // Should NOT call source
    });

    it("should fetch from source and populate cache on cache miss", async () => {
      // Arrange: seed source but not cache
      sourceRepo.seed(testEntity);

      // Act
      const result = await cachedRepo.findById("test-1");

      // Assert
      expect(result).toEqual(testEntity);
      expect(cacheStore.getCalls).toBe(1); // Checked cache
      expect(sourceRepo.findByIdCalls).toBe(1); // Fetched from source
      expect(cacheStore.setCalls).toBe(1); // Populated cache
    });

    it("should return null and not cache when entity not found", async () => {
      // Act
      const result = await cachedRepo.findById("non-existent");

      // Assert
      expect(result).toBeNull();
      expect(sourceRepo.findByIdCalls).toBe(1);
      expect(cacheStore.setCalls).toBe(0); // Should NOT cache null
    });

    it("should fall back to source when cache read fails", async () => {
      // Arrange
      sourceRepo.seed(testEntity);
      cacheStore.shouldError = true;

      // Act
      const result = await cachedRepo.findById("test-1");

      // Assert
      expect(result).toEqual(testEntity);
      expect(sourceRepo.findByIdCalls).toBe(1);
      
      const stats = cachedRepo.getCacheStats();
      expect(stats.errors).toBe(2); // Read error + write error
    });
  });

  describe("save - Write-through caching", () => {
    it("should write to source first then update cache", async () => {
      // Act
      const result = await cachedRepo.save(testEntity);

      // Assert
      expect(result).toEqual(testEntity);
      expect(sourceRepo.saveCalls).toBe(1);
      expect(cacheStore.setCalls).toBe(1);

      // Verify cache was populated
      const cached = await cacheStore.get("test:test-1");
      expect(cached).toEqual(testEntity);
    });

    it("should still save to source when cache write fails", async () => {
      // Arrange
      cacheStore.shouldError = true;

      // Act
      const result = await cachedRepo.save(testEntity);

      // Assert - save should succeed even if cache fails
      expect(result).toEqual(testEntity);
      expect(sourceRepo.saveCalls).toBe(1);
      
      const stats = cachedRepo.getCacheStats();
      expect(stats.errors).toBe(1);
    });
  });

  describe("delete - Cache invalidation", () => {
    it("should delete from source and invalidate cache", async () => {
      // Arrange
      sourceRepo.seed(testEntity);
      await cacheStore.set("test:test-1", testEntity);

      // Act
      const result = await cachedRepo.delete("test-1");

      // Assert
      expect(result).toBe(true);
      expect(sourceRepo.deleteCalls).toBe(1);
      expect(cacheStore.deleteCalls).toBe(1);

      // Verify cache was invalidated
      const cached = await cacheStore.get("test:test-1");
      expect(cached).toBeNull();
    });

    it("should still invalidate cache when delete from source fails", async () => {
      // Arrange: entity not in source
      await cacheStore.set("test:test-1", testEntity);

      // Act
      const result = await cachedRepo.delete("test-1");

      // Assert - cache should still be invalidated
      expect(result).toBe(false); // Not in source
      expect(cacheStore.deleteCalls).toBe(1);
    });
  });

  describe("Cache statistics", () => {
    it("should track cache hits correctly", async () => {
      // Arrange
      await cacheStore.set("test:test-1", testEntity);

      // Act
      await cachedRepo.findById("test-1");
      await cachedRepo.findById("test-1");

      // Assert
      const stats = cachedRepo.getCacheStats();
      expect(stats.hits).toBe(2);
      expect(stats.misses).toBe(0);
      expect(stats.hitRate).toBe(1);
    });

    it("should track cache misses correctly", async () => {
      // Arrange
      sourceRepo.seed(testEntity);

      // Act
      await cachedRepo.findById("test-1");

      // Assert
      const stats = cachedRepo.getCacheStats();
      expect(stats.hits).toBe(0);
      expect(stats.misses).toBe(1);
      expect(stats.hitRate).toBe(0);
    });

    it("should calculate hit rate correctly with mixed hits/misses", async () => {
      // Arrange
      sourceRepo.seed(testEntity);

      // Act: 1 miss (populates cache), then 3 hits
      await cachedRepo.findById("test-1"); // miss
      await cachedRepo.findById("test-1"); // hit
      await cachedRepo.findById("test-1"); // hit
      await cachedRepo.findById("test-1"); // hit

      // Assert
      const stats = cachedRepo.getCacheStats();
      expect(stats.hits).toBe(3);
      expect(stats.misses).toBe(1);
      expect(stats.hitRate).toBe(0.75);
    });

    it("should track writes correctly", async () => {
      // Act
      await cachedRepo.save(testEntity);
      await cachedRepo.save({ ...testEntity, id: "test-2" });

      // Assert
      const stats = cachedRepo.getCacheStats();
      expect(stats.writes).toBe(2);
    });

    it("should track deletes correctly", async () => {
      // Arrange
      sourceRepo.seed(testEntity);
      await cacheStore.set("test:test-1", testEntity);

      // Act
      await cachedRepo.delete("test-1");

      // Assert
      const stats = cachedRepo.getCacheStats();
      expect(stats.deletes).toBe(1);
    });

    it("should reset stats correctly", async () => {
      // Arrange
      sourceRepo.seed(testEntity);
      await cachedRepo.findById("test-1");
      await cachedRepo.save(testEntity);

      // Act
      cachedRepo.resetCacheStats();

      // Assert
      const stats = cachedRepo.getCacheStats();
      expect(stats.hits).toBe(0);
      expect(stats.misses).toBe(0);
      expect(stats.writes).toBe(0);
      expect(stats.deletes).toBe(0);
      expect(stats.errors).toBe(0);
      expect(stats.hitRate).toBe(0);
    });
  });

  describe("Cache management methods", () => {
    it("should invalidate specific cache entry", async () => {
      // Arrange
      await cacheStore.set("test:test-1", testEntity);

      // Act
      await cachedRepo.invalidateCache("test-1");

      // Assert
      const cached = await cacheStore.get("test:test-1");
      expect(cached).toBeNull();
    });

    it("should check if entity is cached", async () => {
      // Arrange
      await cacheStore.set("test:test-1", testEntity);

      // Act & Assert
      expect(await cachedRepo.isCached("test-1")).toBe(true);
      expect(await cachedRepo.isCached("non-existent")).toBe(false);
    });

    it("should refresh entity from source", async () => {
      // Arrange
      sourceRepo.seed(testEntity);
      await cacheStore.set("test:test-1", { ...testEntity, value: 999 }); // Stale cache

      // Act
      const result = await cachedRepo.refresh("test-1");

      // Assert
      expect(result).toEqual(testEntity);
      const cached = await cacheStore.get("test:test-1");
      expect(cached?.value).toBe(42); // Cache updated
    });

    it("should invalidate cache when entity deleted from source", async () => {
      // Arrange
      await cacheStore.set("test:test-1", testEntity);
      // Entity NOT in source

      // Act
      const result = await cachedRepo.refresh("test-1");

      // Assert
      expect(result).toBeNull();
      const cached = await cacheStore.get("test:test-1");
      expect(cached).toBeNull(); // Cache invalidated
    });
  });

  describe("createCachedRepository factory", () => {
    it("should create a cached repository with factory function", async () => {
      // Arrange
      const repo = createCachedRepository(sourceRepo, cacheStore, {
        keyPrefix: "factory-test",
        ttlSeconds: 1800,
      });
      sourceRepo.seed(testEntity);

      // Act
      const result = await repo.findById("test-1");

      // Assert
      expect(result).toEqual(testEntity);
    });
  });

  describe("InMemoryCacheStore", () => {
    it("should work with InMemoryCacheStore", async () => {
      // Arrange
      const memoryCache = new InMemoryCacheStore<TestEntity>(3600);
      const repo = new CachedRepository(sourceRepo, memoryCache, {
        keyPrefix: "memory",
      });
      sourceRepo.seed(testEntity);

      // Act
      await repo.findById("test-1"); // Miss, populates cache
      const result = await repo.findById("test-1"); // Hit

      // Assert
      expect(result).toEqual(testEntity);
      expect(sourceRepo.findByIdCalls).toBe(1); // Only called once
    });

    it("should respect TTL in InMemoryCacheStore", async () => {
      // Arrange
      const memoryCache = new InMemoryCacheStore<TestEntity>(0.001); // 1ms TTL
      await memoryCache.set("test-key", testEntity);

      // Act: wait for TTL to expire
      await new Promise((resolve) => setTimeout(resolve, 10));
      const result = await memoryCache.get("test-key");

      // Assert
      expect(result).toBeNull();
    });
  });
});

describe("CachedRepository - Edge cases", () => {
  let sourceRepo: MockSourceRepository;
  let cacheStore: MockCacheStore;

  beforeEach(() => {
    sourceRepo = new MockSourceRepository();
    cacheStore = new MockCacheStore();
  });

  it("should handle concurrent reads correctly", async () => {
    // Arrange
    const testEntity: TestEntity = { id: "concurrent-1", name: "Test", value: 1 };
    sourceRepo.seed(testEntity);
    const cachedRepo = new CachedRepository(sourceRepo, cacheStore, {
      keyPrefix: "concurrent",
    });

    // Act: multiple concurrent reads
    const results = await Promise.all([
      cachedRepo.findById("concurrent-1"),
      cachedRepo.findById("concurrent-1"),
      cachedRepo.findById("concurrent-1"),
    ]);

    // Assert: all should return the same entity
    results.forEach((result) => {
      expect(result).toEqual(testEntity);
    });
  });

  it("should handle entity with custom key generator", async () => {
    // Arrange
    interface CustomEntity {
      customId: string;
      data: string;
    }
    
    const customRepo: IRepository<CustomEntity, string> = {
      async findById(id: string) {
        return { customId: id, data: "test" };
      },
      async save(entity: CustomEntity) {
        return entity;
      },
      async delete() {
        return true;
      },
    };

    const customCache = new InMemoryCacheStore<CustomEntity>();
    const cachedRepo = new CachedRepository(customRepo, customCache, {
      keyPrefix: "custom",
      keyGenerator: (entity) => (entity as CustomEntity).customId,
    });

    // Act
    const entity: CustomEntity = { customId: "custom-1", data: "test data" };
    await cachedRepo.save(entity);

    // Assert: verify it was cached with custom key
    const cached = await customCache.get("custom:custom-1");
    expect(cached).toEqual(entity);
  });
});
