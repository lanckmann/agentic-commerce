# Repository Architecture

## Overview

This document describes the unified repository architecture for the Agentic Commerce Engine.

**Core Principle:**
- **Prisma (PostgreSQL)** = Source of Truth
- **Redis** = Transparent Cache Layer (write-through)

## Directory Structure

```
src/repositories/
├── core/                    # Core caching infrastructure
│   ├── types.ts            # Base interfaces and types
│   ├── CachedRepository.ts # Generic cache decorator pattern
│   ├── RedisCacheStore.ts  # Redis cache implementation
│   └── index.ts
│
├── interfaces/             # Contract definitions
│   ├── IMerchantRepository.ts
│   ├── IAuditLogRepository.ts
│   ├── IAnalyticsRepository.ts
│   └── ...
│
├── prisma/                 # Prisma implementations (source of truth)
│   ├── PrismaMerchantRepository.ts
│   └── index.ts
│
├── cached/                 # Cached implementations (Prisma + Redis)
│   ├── CachedMerchantRepository.ts  # RECOMMENDED for production
│   └── index.ts
│
├── redis/                  # Legacy Redis-only (backwards compat)
│   ├── RedisMerchantRepository.ts
│   └── ...
│
├── __tests__/             # Unit tests
│   ├── CachedRepository.test.ts
│   └── CachedMerchantRepository.test.ts
│
├── RepositoryRegistry.ts  # Factory/DI container
└── index.ts               # Main exports
```

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                         Service Layer                           │
│                   (e.g., MerchantService)                       │
└────────────────────────────┬────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                    RepositoryRegistry                            │
│              (Factory - returns cached repos)                    │
└────────────────────────────┬────────────────────────────────────┘
                             │
                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                  CachedMerchantRepository                        │
│            (implements IMerchantRepository)                      │
├─────────────────────────────────────────────────────────────────┤
│  ┌─────────────────┐              ┌─────────────────────────┐  │
│  │   Redis Cache   │◄─────────────│  PrismaMerchantRepo     │  │
│  │  (RedisCacheStore)              │  (source of truth)      │  │
│  └─────────────────┘              └─────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
                             │
         ┌───────────────────┴───────────────────┐
         ▼                                       ▼
┌─────────────────┐                    ┌─────────────────┐
│     Redis       │                    │   PostgreSQL    │
│   (Upstash)     │                    │   (via Prisma)  │
└─────────────────┘                    └─────────────────┘
```

## CachedRepository<T> Pattern

The `CachedRepository<T>` is a generic decorator that wraps any repository with transparent caching:

### Key Features

1. **Read-through caching**: 
   - Check cache first
   - On miss, fetch from source and populate cache
   
2. **Write-through caching**:
   - Write to source first (source of truth)
   - Then update cache
   
3. **Automatic invalidation**:
   - Delete operations invalidate cache
   
4. **Statistics tracking**:
   - Hits, misses, writes, deletes, errors
   - Hit rate calculation

### Usage

```typescript
import { getMerchantRepository } from "./repositories";

// Returns CachedMerchantRepository by default
const repo = getMerchantRepository();

// Read - checks cache first, falls back to Prisma
const merchant = await repo.getMerchant("example.myshopify.com");

// Write - writes to Prisma, then updates cache
await repo.saveMerchant("example.myshopify.com", merchantRecord);

// Delete - deletes from Prisma, invalidates cache
await repo.deleteMerchant("example.myshopify.com");

// Cache management
await repo.invalidateCache("example.myshopify.com");
await repo.refresh("example.myshopify.com");
const stats = repo.getCacheStats();
```

## Provider Configuration

The `RepositoryRegistry` supports three providers:

| Provider | Description | Use Case |
|----------|-------------|----------|
| `cached` | Prisma + Redis cache (default) | Production |
| `prisma` | Prisma only, no caching | Testing, debugging |
| `redis` | Redis only (legacy) | Backwards compatibility |

```typescript
import { getRepositoryRegistry } from "./repositories";

const registry = getRepositoryRegistry();

// Configure provider (call before getting repositories)
registry.configure({ provider: "cached" }); // default
registry.configure({ provider: "prisma" }); // no caching
registry.configure({ provider: "redis" });  // legacy
```

## Creating a New Cached Repository

1. **Define the interface** in `interfaces/`:

```typescript
// interfaces/IProductRepository.ts
export interface IProductRepository {
  findById(id: string): Promise<Product | null>;
  save(product: Product): Promise<Product>;
  delete(id: string): Promise<boolean>;
}
```

2. **Create Prisma implementation** in `prisma/`:

```typescript
// prisma/PrismaProductRepository.ts
export class PrismaProductRepository implements IProductRepository {
  async findById(id: string): Promise<Product | null> {
    return prisma.product.findUnique({ where: { id } });
  }
  // ...
}
```

3. **Create cached implementation** in `cached/`:

```typescript
// cached/CachedProductRepository.ts
export class CachedProductRepository implements IProductRepository {
  private readonly prismaRepo: PrismaProductRepository;
  private readonly cache: RedisCacheStore<Product>;
  
  constructor() {
    this.prismaRepo = new PrismaProductRepository();
    this.cache = new RedisCacheStore<Product>("product:cache", 1800);
  }
  
  async findById(id: string): Promise<Product | null> {
    // Check cache first
    const cached = await this.cache.get(id);
    if (cached) return cached;
    
    // Fetch from source
    const product = await this.prismaRepo.findById(id);
    
    // Populate cache
    if (product) await this.cache.set(id, product);
    
    return product;
  }
  // ...
}
```

4. **Register in RepositoryRegistry**

## Cache TTLs

| Entity | TTL | Rationale |
|--------|-----|-----------|
| Merchant | 30 min | Frequently accessed, rarely changes |
| Session Binding | 24 hours | Ephemeral, Redis-only |
| Analytics | No cache | Aggregations from Prisma |
| Audit Logs | No cache | Compliance requires fresh data |

## Testing

### Unit Tests

```bash
npm test -- --grep "CachedRepository"
```

### Mocking in Tests

```typescript
import { getRepositoryRegistry } from "./repositories";
import { MockMerchantRepository } from "./__tests__/mockRepositories";

// Override with mock
const registry = getRepositoryRegistry();
registry.setMerchantRepository(new MockMerchantRepository());
```

## Migration Guide

### From Redis-only to Cached

If you were using the Redis-only repositories:

```typescript
// Before (Redis-only)
import { RedisMerchantRepository } from "./repositories/redis";
const repo = new RedisMerchantRepository();

// After (use registry - automatically uses cached)
import { getMerchantRepository } from "./repositories";
const repo = getMerchantRepository();
```

### Backwards Compatibility

All existing imports continue to work:

```typescript
// These still work
import { IMerchantRepository } from "./repositories";
import { RedisMerchantRepository } from "./repositories";
import { getMerchantRepository } from "./repositories";
```

## Performance Considerations

1. **Cache Hit Rate**: Monitor via `getCacheStats()`. Target > 80% for frequently accessed data.

2. **TTL Tuning**: Adjust based on data volatility and access patterns.

3. **Cache Stampede**: The current implementation doesn't prevent cache stampede. Consider adding lock/singleflight for high-concurrency scenarios.

4. **Memory**: Redis memory usage scales with cached entities. Monitor and set appropriate maxmemory policies.

## Future Improvements

- [ ] Add more Prisma repositories (Audit, Analytics, OAuth, ApiKey)
- [ ] Implement cache warming on startup
- [ ] Add cache stampede protection
- [ ] Implement batch operations (mget/mset)
- [ ] Add distributed cache invalidation for multi-instance deployments
