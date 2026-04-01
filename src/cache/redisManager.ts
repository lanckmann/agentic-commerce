/**
 * Redis Domain Manager
 * ─────────────────────────────────────────────────────────────────────────────
 * Provides logical isolation across Redis usage domains via strict prefixes.
 *
 * Instead of dumping all data into a single flat keyspace, each functional
 * domain (sessions, cache, rate limits, queues, analytics, merchant records,
 * audit logs) gets its own isolated prefix and its own monitoring.
 *
 * WHY PREFIXES OVER SEPARATE DBS?
 *   Many managed Redis providers (Upstash, ElastiCache Serverless, etc.)
 *   don't support multiple databases. Strict prefixes give the same logical
 *   isolation while remaining compatible with every Redis provider.
 *   The env var REDIS_MULTI_DB=true can be set to use actual db indices
 *   when the provider supports it.
 *
 * FEATURES:
 *   - Per-domain key count and memory tracking
 *   - Per-domain health checks (not just a single global PING)
 *   - Documented TTL policy per domain
 *   - Optional multi-db support for self-hosted Redis
 *
 * DOMAIN MAP (db index → prefix → TTL policy):
 *   db:0  sessions       "sess:"       TTL: 24h
 *   db:1  cache          "cache:"      TTL: 1h (product/feed/semantic)
 *   db:2  ratelimits     "rl:"         TTL: sliding window (≤10min)
 *   db:3  queues         "queue:"      TTL: 7d (webhook jobs), 30d (DLQ)
 *   db:4  analytics      "stats:"      TTL: 90d
 *   db:5  merchants      "merch:"      TTL: 30d (encrypted credentials)
 *   db:6  audit          "audit:"      TTL: 365d (compliance retention)
 */

import { getRedisClient, RedisConfig, _setDomainClientResolver, type RedisClientType } from "./redisClient.js";
import { _setEncryptedDomainClientResolver } from "./encryptedRedisStore.js";
import { logger } from "../utils/logger.js";
import type { DomainClientResolver } from "../types/redis.types.js";

// ── Domain definitions ──────────────────────────────────────────────────────

export type RedisDomain =
  | "sessions"
  | "cache"
  | "ratelimits"
  | "queues"
  | "analytics"
  | "merchants"
  | "audit";

export interface DomainConfig {
  /** Strict key prefix injected before every key in this domain */
  prefix: string;
  /** Redis DB index (used only when REDIS_MULTI_DB=true) */
  dbIndex: number;
  /** Human-readable description */
  description: string;
  /** Default TTL policy documentation */
  ttlPolicy: string;
  /** Default TTL in seconds (informational — stores set their own) */
  defaultTTLSeconds: number;
}

export const DOMAIN_CONFIGS: Record<RedisDomain, DomainConfig> = {
  sessions: {
    prefix: "sess:",
    dbIndex: 0,
    description: "OAuth sessions, session-merchant bindings, Shopify sessions",
    ttlPolicy: "24h for active sessions, 30d for Shopify session persistence",
    defaultTTLSeconds: 86_400,
  },
  cache: {
    prefix: "cache:",
    dbIndex: 1,
    description: "Product data cache, feed cache, semantic index, partner config",
    ttlPolicy: "1h default, 15min for feeds, 7d for semantic index",
    defaultTTLSeconds: 3_600,
  },
  ratelimits: {
    prefix: "rl:",
    dbIndex: 2,
    description: "Rate limit sliding windows (per-merchant, per-IP, per-API-key)",
    ttlPolicy: "Sliding window ≤ 10min, stats aggregated 24h",
    defaultTTLSeconds: 600,
  },
  queues: {
    prefix: "queue:",
    dbIndex: 3,
    description: "Webhook processing queues, DLQ, job state, scheduled tasks",
    ttlPolicy: "7d for active jobs, 30d for DLQ/history, 90d for stats",
    defaultTTLSeconds: 604_800,
  },
  analytics: {
    prefix: "stats:",
    dbIndex: 4,
    description: "Daily stats, agent stats, product performance, lifecycle tracking",
    ttlPolicy: "90d rolling window",
    defaultTTLSeconds: 7_776_000,
  },
  merchants: {
    prefix: "merch:",
    dbIndex: 5,
    description: "Encrypted merchant credentials, developer API keys, billing plans",
    ttlPolicy: "30d for credentials (with encryption), no-expiry for API keys",
    defaultTTLSeconds: 2_592_000,
  },
  audit: {
    prefix: "audit:",
    dbIndex: 6,
    description: "Audit log entries, per-merchant logs, compliance stats",
    ttlPolicy: "365d (1 year compliance retention)",
    defaultTTLSeconds: 31_536_000,
  },
};

// ── Per-domain metrics ──────────────────────────────────────────────────────

export interface DomainMetrics {
  domain: RedisDomain;
  prefix: string;
  keyCount: number;
  approximateMemoryBytes: number | null; // null if MEMORY USAGE unavailable
  status: "healthy" | "degraded" | "unhealthy" | "unknown";
  latencyMs: number;
  lastCheckedAt: string;
  error?: string;
}

export interface RedisManagerHealth {
  overallStatus: "healthy" | "degraded" | "unhealthy";
  domains: DomainMetrics[];
  totalKeyCount: number;
  serverInfo: {
    redisVersion: string;
    usedMemoryHuman: string;
    connectedClients: number;
    uptimeSeconds: number;
  } | null;
}

// ── Whether to use multi-db or prefix-only isolation ────────────────────────

const USE_MULTI_DB = process.env.REDIS_MULTI_DB === "true";

// Per-domain Redis client cache (used only in multi-db mode)
const domainClients = new Map<RedisDomain, RedisClientType>();

// ── Core API ────────────────────────────────────────────────────────────────

/**
 * Get the Redis client for a specific domain.
 *
 * In prefix-only mode (default): returns the global shared client.
 * In multi-db mode: returns a dedicated client connected to the domain's db index.
 *
 * The domain prefix is NOT applied here — that's the responsibility of
 * DomainRedisStore (or the caller). This just routes to the right connection.
 */
export function getDomainClient(domain: RedisDomain): RedisClientType {
  if (!USE_MULTI_DB) {
    return getRedisClient();
  }

  // Multi-db mode: one connection per db index
  let client = domainClients.get(domain);
  if (client) return client;

  const config = DOMAIN_CONFIGS[domain];
  client = getRedisClient({ db: config.dbIndex } as Partial<RedisConfig>);
  domainClients.set(domain, client);
  return client;
}

/**
 * Build the full key for a domain. All keys MUST go through this to ensure
 * isolation — no service should construct raw Redis keys.
 */
export function domainKey(domain: RedisDomain, storePrefix: string, key: string): string {
  const domainPrefix = DOMAIN_CONFIGS[domain].prefix;
  return `${domainPrefix}${storePrefix}:${key}`;
}

/**
 * Map a legacy store prefix to its logical domain.
 * Used for backward-compatible wiring: existing stores declare a prefix
 * like "analytics:daily" and this function tells you it belongs to the
 * "analytics" domain.
 */
export function resolveDomain(storePrefix: string): RedisDomain {
  // Match by known prefix patterns
  const prefixMap: [string, RedisDomain][] = [
    // Sessions domain
    ["oauth:", "sessions"],
    ["shopify:session", "sessions"],
    ["shopify:shop-sessions", "sessions"],
    ["merchant:session", "sessions"],

    // Cache domain
    ["feed:", "cache"],
    ["semantic:", "cache"],
    ["partner:", "cache"],
    ["health:", "cache"],

    // Rate limits domain
    ["ratelimit", "ratelimits"],

    // Queues domain
    ["webhook:", "queues"],
    ["scheduler:", "queues"],
    ["a2a:", "queues"],
    ["drip:", "queues"],
    ["email:", "queues"],
    ["notification:", "queues"],
    ["export:", "queues"],

    // Analytics domain
    ["analytics:", "analytics"],

    // Merchants domain
    ["merchant:config", "merchants"],
    ["dev:api:", "merchants"],
    ["billing:", "merchants"],
    ["loyalty:", "merchants"],
    ["template:", "merchants"],

    // Audit domain
    ["audit:", "audit"],

    // Default: payment idempotency → sessions (transactional)
    ["payment:", "sessions"],
  ];

  for (const [pattern, domain] of prefixMap) {
    if (storePrefix.startsWith(pattern)) return domain;
  }

  // Fallback: unknown prefixes go to cache (short-lived, safest default)
  logger.warn(
    { storePrefix },
    "[RedisManager] Unknown store prefix — defaulting to 'cache' domain"
  );
  return "cache";
}

// ── Per-domain health check ─────────────────────────────────────────────────

/**
 * Run health check for a single Redis domain.
 * Tests read/write latency and counts keys under this domain's prefix.
 */
async function checkDomainHealth(domain: RedisDomain): Promise<DomainMetrics> {
  const config = DOMAIN_CONFIGS[domain];
  const start = Date.now();

  try {
    const client = getDomainClient(domain);

    // 1. PING latency
    await client.ping();

    // 2. Count keys under this domain's prefix
    //    Use SCAN COUNT estimation — exact count would be O(N) and dangerous.
    //    We sample up to 500 keys via a single SCAN pass for an approximation.
    let keyCount = 0;
    const globalPrefix = process.env.REDIS_KEY_PREFIX || "agentic:";
    const scanPattern = `${globalPrefix}${config.prefix}*`;

    let cursor = "0";
    let scanPasses = 0;
    const MAX_SCAN_PASSES = 5; // limit to keep health check fast

    do {
      const [nextCursor, keys] = await client.scan(
        cursor, "MATCH", scanPattern, "COUNT", 200
      );
      cursor = nextCursor;
      keyCount += keys.length;
      scanPasses++;
    } while (cursor !== "0" && scanPasses < MAX_SCAN_PASSES);

    // If we hit the pass limit, the count is approximate (add indicator)
    const isApproximate = cursor !== "0";

    // 3. Sample memory usage (pick first key if any exist)
    let memoryBytes: number | null = null;
    try {
      const [, sampleKeys] = await client.scan(
        "0", "MATCH", scanPattern, "COUNT", 1
      );
      if (sampleKeys.length > 0) {
        // MEMORY USAGE is available since Redis 4.0
        const usage = await client.call("MEMORY", "USAGE", sampleKeys[0]);
        if (typeof usage === "number") {
          // Extrapolate: sampleMemory × keyCount (rough estimate)
          memoryBytes = usage * (keyCount || 1);
        }
      }
    } catch {
      // MEMORY USAGE not supported (e.g., Upstash) — that's fine
      memoryBytes = null;
    }

    return {
      domain,
      prefix: config.prefix,
      keyCount: isApproximate ? keyCount : keyCount, // consumer can check via latencyMs
      approximateMemoryBytes: memoryBytes,
      status: "healthy",
      latencyMs: Date.now() - start,
      lastCheckedAt: new Date().toISOString(),
    };
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : "Domain health check failed";
    return {
      domain,
      prefix: config.prefix,
      keyCount: 0,
      approximateMemoryBytes: null,
      status: "unhealthy",
      latencyMs: Date.now() - start,
      lastCheckedAt: new Date().toISOString(),
      error: errorMessage,
    };
  }
}

/**
 * Parse Redis INFO output into a key-value object.
 */
function parseRedisInfo(info: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of info.split("\r\n")) {
    if (line.startsWith("#") || !line.includes(":")) continue;
    const [key, ...rest] = line.split(":");
    result[key] = rest.join(":");
  }
  return result;
}

/**
 * Run health checks across ALL Redis domains + server-level metrics.
 */
export async function getRedisManagerHealth(): Promise<RedisManagerHealth> {
  // Run all domain checks in parallel
  const allDomains: RedisDomain[] = [
    "sessions", "cache", "ratelimits", "queues", "analytics", "merchants", "audit",
  ];

  const domainResults = await Promise.all(
    allDomains.map((d) => checkDomainHealth(d))
  );

  // Server-level info
  let serverInfo: RedisManagerHealth["serverInfo"] = null;
  try {
    const client = getRedisClient();
    const info = await client.info("server");
    const memInfo = await client.info("memory");
    const clientInfo = await client.info("clients");

    const serverParsed = parseRedisInfo(info);
    const memParsed = parseRedisInfo(memInfo);
    const clientParsed = parseRedisInfo(clientInfo);

    serverInfo = {
      redisVersion: serverParsed["redis_version"] || "unknown",
      usedMemoryHuman: memParsed["used_memory_human"] || "unknown",
      connectedClients: parseInt(clientParsed["connected_clients"] || "0", 10),
      uptimeSeconds: parseInt(serverParsed["uptime_in_seconds"] || "0", 10),
    };
  } catch {
    // INFO might not be available on all providers
  }

  const totalKeyCount = domainResults.reduce((sum, d) => sum + d.keyCount, 0);

  // Aggregate status
  let overallStatus: "healthy" | "degraded" | "unhealthy" = "healthy";
  if (domainResults.some((d) => d.status === "unhealthy")) {
    overallStatus = "unhealthy";
  } else if (domainResults.some((d) => d.status === "degraded")) {
    overallStatus = "degraded";
  }

  return {
    overallStatus,
    domains: domainResults,
    totalKeyCount,
    serverInfo,
  };
}

// ── Utility: close all domain connections ───────────────────────────────────

export async function closeAllDomainConnections(): Promise<void> {
  for (const [, client] of domainClients) {
    try {
      await client.quit();
    } catch {
      // Ignore close errors
    }
  }
  domainClients.clear();
}

/**
 * Get a summary of all domain configurations for documentation / admin UI.
 */
export function getDomainConfigSummary(): Array<DomainConfig & { domain: RedisDomain }> {
  return (Object.entries(DOMAIN_CONFIGS) as [RedisDomain, DomainConfig][]).map(
    ([domain, config]) => ({ ...config, domain })
  );
}

// ── Auto-register domain client resolver ────────────────────────────────────
// This wires up the RedisStore class in redisClient.ts to route through
// getDomainClient() transparently. Must run at import time.

_setDomainClientResolver(getDomainClient as unknown as DomainClientResolver);
_setEncryptedDomainClientResolver(getDomainClient as unknown as DomainClientResolver);
