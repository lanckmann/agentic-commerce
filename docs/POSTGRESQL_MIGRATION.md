# PostgreSQL Migration Guide

## Overview

This document describes the migration from Redis-only storage to a hybrid PostgreSQL + Redis architecture for the Agentic Commerce Engine.

### Why This Migration?

**Problem:** Using Redis as the sole data store creates a significant risk of data loss. Redis is an in-memory database optimized for speed, not durability.

**Solution:** 
- **PostgreSQL** → Durable data (merchant credentials, audit logs, analytics, API keys, sessions, billing)
- **Redis** → Ephemeral data (cache, rate limits, queues, idempotency keys)

## Data Classification

| Category | Redis Keys | Storage | Reason |
|----------|------------|---------|--------|
| Merchant credentials | `merchant:config:*` | PostgreSQL | Encrypted tokens, critical |
| Audit logs | `audit:*` | PostgreSQL | Compliance, 90-day retention |
| Analytics | `analytics:*` | PostgreSQL | Business metrics |
| Lifecycle metrics | `analytics:lifecycle:*` | PostgreSQL | KPIs |
| API keys | `devapi:*` | PostgreSQL | Secrets, long-lived |
| OAuth sessions | `shopify:session:*` | PostgreSQL | Offline tokens |
| Billing records | `billing:*` | PostgreSQL | Financial data |
| OAuth codes/tokens | `oauth:code:*`, `oauth:token:*` | Redis | Short TTL (<1h) |
| Feed cache | `feed:cache:*` | Redis | Pure cache |
| Rate limits | `ratelimit:*` | Redis | Real-time counters |
| Queues | `webhook:*`, `drip:*` | Redis | Transient jobs |
| Session bindings | `merchant:session:*` | Redis | 24h TTL |

## Prerequisites

1. **PostgreSQL 14+** running and accessible
2. **Node.js 20+** installed
3. **Redis** still running (for cache layer)

## Migration Steps

### 1. Install Dependencies

```bash
npm install
```

This will install:
- `@prisma/client` - PostgreSQL ORM client
- `prisma` - Schema/migration tooling

### 2. Configure Environment

Add to your `.env` file:

```env
# PostgreSQL connection
DATABASE_URL="postgresql://user:password@localhost:5432/agentic_commerce?schema=public"

# Encryption key for credentials (REQUIRED - generate a secure random string)
ENCRYPTION_SECRET="your-32-char-secret-key-here"
```

### 3. Generate Prisma Client

```bash
npm run db:generate
```

### 4. Run Database Migrations

For development:
```bash
npm run db:migrate
```

For production:
```bash
npm run db:migrate:deploy
```

### 5. Migrate Existing Data

First, do a dry run to see what will be migrated:

```bash
npm run migrate:redis:dry
```

If everything looks correct, run the actual migration:

```bash
npm run migrate:redis
```

### 6. Verify Migration

```bash
# Open Prisma Studio to inspect data
npm run db:studio
```

### 7. Update Application Code (Already Done)

The repository pattern has been implemented in `src/database/repositories/`. Existing services can gradually switch from direct Redis calls to repository methods.

## Docker Deployment

Use docker-compose for a complete local environment:

```bash
# Start all services (PostgreSQL, Redis, App)
docker-compose up -d

# View logs
docker-compose logs -f app

# Access Prisma Studio (development)
docker-compose --profile dev up prisma-studio
```

## Schema Overview

```
┌─────────────────────────────────────────────────────────────┐
│                        merchants                            │
├─────────────────────────────────────────────────────────────┤
│ id, store_domain, encrypted_access_token, billing_plan...  │
└─────────────────────────────────────────────────────────────┘
         │
         ├──── audit_logs (security/compliance events)
         │
         ├──── analytics_events (funnel tracking)
         │
         ├──── analytics_daily_summaries (aggregated metrics)
         │
         ├──── merchant_lifecycles (time-to-value metrics)
         │
         ├──── api_keys (developer portal keys)
         │
         ├──── oauth_sessions (Shopify offline tokens)
         │
         └──── billing_records (subscription/usage tracking)
```

## Repository Pattern

All PostgreSQL access is abstracted through repositories:

```typescript
import { 
  getMerchantByDomain,
  writeAuditLog,
  recordFunnelEvent,
  createApiKey,
} from "./database/repositories/index.js";

// Get merchant (decrypts credentials automatically)
const merchant = await getMerchantByDomain("store.myshopify.com");

// Write audit log
await writeAuditLog({
  action: "auth.login",
  severity: "info",
  merchantDomain: "store.myshopify.com",
  actor: "merchant",
  actorType: "merchant",
  success: true,
});

// Record analytics event
await recordFunnelEvent({
  stage: "ai_order",
  merchantDomain: "store.myshopify.com",
  agentId: "agent-123",
  revenue: 99.99,
  currency: "USD",
  timestamp: new Date().toISOString(),
});
```

## Rollback Plan

If issues occur after migration:

1. **Stop the application**
2. **Redis data is still intact** - the migration script does not delete Redis keys
3. **Revert code changes** to use Redis-only storage
4. **Restart application**

## Monitoring

### Health Checks

The `/health` endpoint now includes PostgreSQL status:

```json
{
  "status": "healthy",
  "postgres": {
    "healthy": true,
    "latencyMs": 2
  },
  "redis": {
    "healthy": true,
    "latencyMs": 1
  }
}
```

### Slow Query Logging

In development, queries taking >100ms are logged as warnings.

## Performance Considerations

1. **Connection Pooling** - Prisma handles connection pooling automatically
2. **Indexes** - All frequently-queried columns are indexed (see `prisma/schema.prisma`)
3. **Read Replicas** - For scale, add `?replicaRead=true` to DATABASE_URL
4. **Caching** - Redis still caches hot data; PostgreSQL is the source of truth

## Troubleshooting

### "Cannot find module '@prisma/client'"

Run `npm run db:generate` to generate the Prisma client.

### "Connection refused to PostgreSQL"

1. Check DATABASE_URL in `.env`
2. Ensure PostgreSQL is running: `docker-compose ps`
3. Check firewall rules

### "Migration failed"

1. Check migration status: `npx prisma migrate status`
2. Reset if needed (DESTROYS DATA): `npx prisma migrate reset`

### "Decryption failed"

Ensure `ENCRYPTION_SECRET` matches the key used when data was encrypted. If changed, credentials must be re-encrypted.
