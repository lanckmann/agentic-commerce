# Performance Baseline — Agentic Commerce Engine

> **Date**: 2026-03-31  
> **Version**: 1.0.0  
> **Status**: Baseline Established

## Executive Summary

This document establishes performance baselines and SLO targets for the Agentic Commerce Engine. All benchmarks should be run against a local development environment first, then validated in staging before production deployment.

---

## 1. SLO Targets

### 1.1 API Endpoint Latency

| Endpoint | Method | p99 Target | p95 Target | Mean Target |
|----------|--------|------------|------------|-------------|
| `/health` | GET | < 10ms | < 5ms | < 3ms |
| `/.well-known/ucp` | GET | < 50ms | < 30ms | < 15ms |
| `/mcp/message` (search_catalog) | POST | < 500ms | < 300ms | < 150ms |
| `/mcp/message` (create_checkout_session) | POST | < 1000ms | < 700ms | < 400ms |
| `/a2a/inbox` | POST | < 200ms | < 100ms | < 50ms |
| `/feeds/openai-products.json` | GET | < 2000ms | < 1500ms | < 1000ms |

### 1.2 Cold Start Performance

| Metric | Target | Critical Threshold |
|--------|--------|-------------------|
| Total Cold Start | < 5s | < 10s |
| Time to First Health | < 3s | < 5s |
| Time to First MCP Response | < 1s (after healthy) | < 2s |

### 1.3 Redis Performance

| Operation | p99 Target | Throughput Target |
|-----------|------------|-------------------|
| GET | < 1ms | > 100,000 ops/sec |
| SET | < 1ms | > 100,000 ops/sec |
| SETEX | < 1ms | > 80,000 ops/sec |
| Pipeline (100 ops) | < 10ms | > 50,000 ops/sec |

### 1.4 Database Performance

| Metric | Target |
|--------|--------|
| Query p99 | < 100ms |
| Connection pool utilization | < 80% |
| Slow queries (>100ms) | < 1% of total |

### 1.5 Frontend Bundle Size

| Metric | Target | Critical Threshold |
|--------|--------|-------------------|
| Total Bundle (gzipped) | < 500KB | < 750KB |
| Initial JS | < 200KB | < 300KB |
| Vendor chunk | < 250KB | < 400KB |

---

## 2. Benchmark Commands

### 2.1 Quick Start

```bash
# Run all benchmarks
npm run benchmark:all

# Individual benchmarks
npm run benchmark:endpoints    # API endpoint latency
npm run benchmark:redis        # Redis performance
npm run profile:local          # Application profiling
npm run profile:cold-start     # Cold start measurement
npm run bundle:analyze         # Frontend bundle analysis
```

### 2.2 Detailed Endpoint Benchmark

```bash
# Default: 30s duration, 10 connections
npx ts-node scripts/benchmark-endpoints.ts

# Custom configuration
npx ts-node scripts/benchmark-endpoints.ts --duration 60 --connections 20

# Using autocannon directly
npx autocannon -c 10 -d 30 http://localhost:3000/health
npx autocannon -c 10 -d 30 http://localhost:3000/.well-known/ucp
npx autocannon -c 10 -d 30 -m POST \
  -H "Content-Type: application/json" \
  -b '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search_catalog","arguments":{"query":"test","limit":5}}}' \
  http://localhost:3000/mcp/message
```

### 2.3 Cold Start Measurement

```bash
# Default: 5 runs
npm run profile:cold-start

# Custom runs
npx ts-node scripts/cold-start.ts --runs 10 --port 3000
```

### 2.4 Redis Benchmark

```bash
# Default: 1000 iterations
npx ts-node scripts/redis-benchmark.ts

# Custom iterations
npx ts-node scripts/redis-benchmark.ts --iterations 5000
```

### 2.5 Bundle Analysis

```bash
# Generate bundle visualization
cd frontend && npm run build:analyze

# Check bundle size limits
npm run bundle:check
```

---

## 3. Profiling Tools

### 3.1 Clinic.js Profiling

```bash
# Doctor - General diagnostics
npm run profile:clinic:doctor

# Flame - CPU profiling
npm run profile:clinic:flame

# BubbleProf - Async operations
npm run profile:clinic:bubbleprof

# All profiles with load testing
npm run profile:clinic:all
```

### 3.2 Node.js Built-in Profiling

```bash
# Generate V8 profiling data
node --prof dist/server.js

# Process the profiling data
node --prof-process isolate-*.log > profile.txt
```

### 3.3 Memory Profiling

```bash
# Generate heap snapshot
node --inspect dist/server.js
# Then in Chrome DevTools: Memory > Take heap snapshot
```

---

## 4. Database Performance

### 4.1 Slow Query Configuration

Environment variables for Prisma slow query logging:

```env
# Enable query logging in production (default: only in development)
PRISMA_LOG_QUERIES=true

# Slow query threshold in milliseconds (default: 100)
PRISMA_SLOW_QUERY_MS=100
```

### 4.2 Index Analysis

Current indexes defined in `prisma/schema.prisma`:

**Merchants**
- `@@index([storeDomain])` - Lookup by store domain
- `@@index([billingPlan])` - Filter by plan
- `@@index([enabled])` - Filter active merchants

**AuditLogs**
- `@@index([merchantId, timestamp(sort: Desc)])` - Merchant audit history
- `@@index([action, timestamp(sort: Desc)])` - Action filtering
- `@@index([severity, timestamp(sort: Desc)])` - Severity filtering
- `@@index([actor, timestamp(sort: Desc)])` - Actor filtering
- `@@index([timestamp(sort: Desc)])` - Recent logs

**AnalyticsEvents**
- `@@index([merchantId, eventType, dateKey])` - Funnel queries
- `@@index([merchantId, dateKey])` - Daily merchant stats
- `@@index([eventType, dateKey])` - Event type aggregation
- `@@index([productId, dateKey])` - Product analytics
- `@@index([agentId, dateKey])` - Agent analytics
- `@@index([timestamp(sort: Desc)])` - Recent events

### 4.3 Common N+1 Query Patterns to Avoid

```typescript
// ❌ N+1 Pattern - Avoid
const merchants = await prisma.merchant.findMany();
for (const merchant of merchants) {
  const logs = await prisma.auditLog.findMany({
    where: { merchantId: merchant.id }
  });
}

// ✅ Use includes/joins
const merchants = await prisma.merchant.findMany({
  include: { auditLogs: { take: 10 } }
});

// ✅ Or batch query
const merchantIds = merchants.map(m => m.id);
const logs = await prisma.auditLog.findMany({
  where: { merchantId: { in: merchantIds } }
});
```

---

## 5. Redis Cache Analysis

### 5.1 TTL Configuration

Current TTL settings (`src/cache/redisClient.ts`):

| Cache Type | TTL | Rationale |
|------------|-----|-----------|
| OAuth Code | 600s (10min) | Short-lived auth codes |
| Access Token | 3600s (1hr) | Standard token lifetime |
| Feed Cache | 900s (15min) | Balance freshness vs load |
| Session | 86400s (24hr) | User session duration |
| Partner Config | 3600s (1hr) | Partner settings cache |
| Idempotency | 86400s (24hr) | Prevent duplicate orders |
| Semantic Index | 604800s (7d) | AI product enrichment |

### 5.2 Domain Prefixes

| Domain | Prefix | Use Case |
|--------|--------|----------|
| Sessions | `sess:` | OAuth, Shopify sessions |
| Cache | `cache:` | Feed, semantic, partner caches |
| Rate Limits | `rl:` | API rate limiting |
| Queues | `queue:` | BullMQ job queues |
| Analytics | `stats:` | Analytics counters |
| Merchants | `merch:` | Merchant config cache |
| Audit | `audit:` | Audit log buffering |

### 5.3 Cache Hit Rate Monitoring

Monitor cache effectiveness via Redis INFO:

```bash
redis-cli INFO stats | grep keyspace
```

Target hit rate: > 80% for frequently accessed caches.

---

## 6. Frontend Performance

### 6.1 Bundle Composition

Current chunk splitting strategy (`frontend/vite.config.ts`):

```javascript
manualChunks: {
  'vendor-react': ['react', 'react-dom', 'react-router-dom'],
  'vendor-polaris': ['@shopify/polaris'],
  'vendor-utils': ['zustand'],
}
```

### 6.2 Large Dependencies to Watch

| Package | Typical Size | Optimization |
|---------|--------------|--------------|
| `@shopify/polaris` | ~200KB | Tree-shaking, lazy load |
| `react-dom` | ~40KB | Already optimized |
| `lodash` | ~70KB | Use `lodash-es` + tree-shaking |
| `date-fns` | Variable | Import only needed functions |

### 6.3 Bundle Size Check

The `scripts/check-bundle-size.js` script validates:
- Total gzipped size < 500KB
- No single chunk > 250KB
- Source maps not included in production

---

## 7. Bottleneck Identification

### 7.1 Common Performance Issues

| Issue | Symptom | Solution |
|-------|---------|----------|
| Slow DB queries | p99 > 100ms on MCP endpoints | Add indexes, optimize queries |
| Redis latency | p99 > 1ms on cache ops | Check network, use pipeline |
| Large payloads | High mean latency | Pagination, compression |
| Memory leaks | RSS growth over time | Profile with clinic doctor |
| Event loop blocking | High latency variance | Async operations, worker threads |
| Cold start delay | > 5s startup time | Lazy loading, reduce imports |

### 7.2 Diagnostic Checklist

When performance degrades:

1. **Check health endpoint**: Is the baseline affected?
2. **Database latency**: Check `/health` postgres.latencyMs
3. **Redis connectivity**: Check `/health` redis.status
4. **Memory usage**: Monitor RSS via `process.memoryUsage()`
5. **Event loop**: Run clinic doctor
6. **Query analysis**: Enable PRISMA_LOG_QUERIES=true

---

## 8. Optimization Recommendations

### 8.1 Quick Wins

- [ ] Enable Brotli compression for responses > 1KB
- [ ] Implement response caching for UCP discovery endpoint
- [ ] Add `Cache-Control` headers to static feeds
- [ ] Use Redis pipeline for batch operations

### 8.2 Medium-term Improvements

- [ ] Implement query result caching for search_catalog
- [ ] Add connection pooling metrics to health endpoint
- [ ] Create materialized views for analytics dashboards
- [ ] Implement request coalescing for duplicate queries

### 8.3 Long-term Architecture

- [ ] Consider read replicas for analytics queries
- [ ] Evaluate edge caching (Cloudflare, Fastly) for feeds
- [ ] Implement request priority queuing under load
- [ ] Add circuit breakers for external API calls

---

## 9. Monitoring & Alerting

### 9.1 Key Metrics to Track

```typescript
// OpenTelemetry metrics (src/lib/metrics.ts)
- http_request_duration_ms (histogram)
- http_requests_total (counter)
- db_query_duration_ms (histogram)
- redis_operation_duration_ms (histogram)
- cache_hit_total / cache_miss_total (counters)
```

### 9.2 Alert Thresholds

| Metric | Warning | Critical |
|--------|---------|----------|
| `/health` p99 | > 20ms | > 50ms |
| `/mcp/message` p99 | > 750ms | > 1500ms |
| Error rate | > 1% | > 5% |
| Cold start time | > 7s | > 15s |
| Memory usage | > 70% limit | > 90% limit |

---

## 10. Report Archive

Benchmark reports are saved to `tests/performance/reports/`:

- `benchmark_<timestamp>.json` - Endpoint benchmark results
- `redis_benchmark_<timestamp>.json` - Redis performance results
- `profile_<timestamp>.json` - Local profiling results
- `cold_start_<timestamp>.json` - Cold start measurements

Review historical reports to track performance trends.

---

## Appendix A: Environment Variables

```env
# Performance tuning
PRISMA_LOG_QUERIES=true          # Enable query logging
PRISMA_SLOW_QUERY_MS=100         # Slow query threshold (ms)

# Benchmark configuration
BASE_URL=http://localhost:3000   # Target URL for benchmarks
DURATION=30                      # Default benchmark duration (s)
CONNECTIONS=10                   # Default concurrent connections
ITERATIONS=1000                  # Default iterations for profiling

# Redis configuration
REDIS_URL=redis://localhost:6379
REDIS_KEY_PREFIX=agentic:
```

## Appendix B: CI Integration

Add to `.github/workflows/performance.yml`:

```yaml
name: Performance Tests

on:
  pull_request:
    branches: [main]
  schedule:
    - cron: '0 2 * * 1'  # Weekly Monday 2am

jobs:
  benchmark:
    runs-on: ubuntu-latest
    services:
      redis:
        image: redis:7
        ports:
          - 6379:6379
      postgres:
        image: postgres:15
        env:
          POSTGRES_PASSWORD: test
        ports:
          - 5432:5432
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
      - run: npm ci
      - run: npm run build
      - run: npm run benchmark:endpoints -- --duration 10
        env:
          DATABASE_URL: postgresql://postgres:test@localhost:5432/test
          REDIS_URL: redis://localhost:6379
```
