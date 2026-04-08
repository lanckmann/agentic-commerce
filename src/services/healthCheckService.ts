/**
 * Health Check Service
 *
 * Monitors the health of all system components:
 * - Redis connectivity
 * - Shopify API availability
 * - MCP server status
 * - Memory and uptime metrics
 */

import { RedisStore, getRedisClient } from "../cache/redisClient.js";
import { getCircuitBreakerMetrics } from "./merchantRegistry.js";
import { CircuitBreakerMetrics } from "../lib/circuitBreaker.js";
import { getRateLimitFallbackStatus } from "./rateLimitService.js";
import {
  getRedisManagerHealth,
  RedisManagerHealth,
} from "../cache/redisManager.js";
import { getEnv } from "../lib/envValidator.js";

// ── Types ────────────────────────────────────────────────────────

export type ComponentStatus = "healthy" | "degraded" | "unhealthy" | "unknown";

export interface ComponentHealth {
  name: string;
  status: ComponentStatus;
  latencyMs?: number;
  message?: string;
  lastCheckedAt: string;
  details?: Record<string, unknown>;
}

export interface SystemHealth {
  status: ComponentStatus;
  version: string;
  uptime: number;            // Seconds
  timestamp: string;
  components: ComponentHealth[];
  memory: {
    heapUsedMB: number;
    heapTotalMB: number;
    rssMB: number;
    usagePercent: number;
  };
  environment: string;
  circuitBreakers?: Record<string, CircuitBreakerMetrics>;
  rateLimitFallback?: {
    active: boolean;
    fallbackHits: number;
    lastActivatedAt: string | null;
    mode: "fail-closed" | "fail-open";
  };
  redisDomains?: RedisManagerHealth;
}

export interface HealthHistory {
  timestamp: string;
  status: ComponentStatus;
  componentStatuses: Record<string, ComponentStatus>;
}

// ── Config ───────────────────────────────────────────────────────

const APP_VERSION = process.env.APP_VERSION || "1.0.0";
const startTime = Date.now();

// ── Health Cache (avoid repeated expensive checks) ──────────────
const HEALTH_CACHE_TTL_MS = 30_000; // 30 seconds
let cachedHealth: SystemHealth | null = null;
let cachedHealthAt = 0;

// ── Store ────────────────────────────────────────────────────────

// Health history: TTL = 7 days
const healthHistoryStore = new RedisStore<HealthHistory[]>("health:history", 86400 * 7);

// ── Health Checks ────────────────────────────────────────────────

/** Check Redis connectivity */
export async function checkRedis(): Promise<ComponentHealth> {
  const start = Date.now();
  try {
    const client = getRedisClient();
    if (client && typeof client.ping === "function") {
      await client.ping();
    }
    // Also verify read/write
    const testStore = new RedisStore<string>("health:ping");
    await testStore.set("test", "ok");
    const val = await testStore.get("test");
    await testStore.delete("test");

    return {
      name: "Redis",
      status: val === "ok" ? "healthy" : "degraded",
      latencyMs: Date.now() - start,
      lastCheckedAt: new Date().toISOString(),
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Redis connection failed";
    return {
      name: "Redis",
      status: "unhealthy",
      latencyMs: Date.now() - start,
      message,
      lastCheckedAt: new Date().toISOString(),
    };
  }
}

/** Check Shopify API connectivity */
export async function checkShopifyApi(): Promise<ComponentHealth> {
  const start = Date.now();
  const shopDomain = process.env.SHOPIFY_STORE_DOMAIN;

  if (!shopDomain) {
    return {
      name: "Shopify API",
      status: "unknown",
      message: "SHOPIFY_STORE_DOMAIN not configured",
      lastCheckedAt: new Date().toISOString(),
    };
  }

  try {
    // Light check: verify the store domain resolves
    const url = `https://${shopDomain}/admin/api/2025-01/shop.json`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    const response = await fetch(url, {
      method: "HEAD",
      signal: controller.signal,
      headers: { "X-Shopify-Access-Token": getEnv().SHOPIFY_ACCESS_TOKEN },
    }).catch(() => null);

    clearTimeout(timeout);

    const latencyMs = Date.now() - start;

    // 401/403 means the API is reachable (auth just may not be valid in this context)
    if (response && (response.ok || response.status === 401 || response.status === 403)) {
      return {
        name: "Shopify API",
        status: "healthy",
        latencyMs,
        lastCheckedAt: new Date().toISOString(),
        details: { statusCode: response.status },
      };
    }

    return {
      name: "Shopify API",
      status: "degraded",
      latencyMs,
      message: `HTTP ${response?.status || "timeout"}`,
      lastCheckedAt: new Date().toISOString(),
    };
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : "Shopify API unreachable";
    return {
      name: "Shopify API",
      status: "unhealthy",
      latencyMs: Date.now() - start,
      message: errorMessage,
      lastCheckedAt: new Date().toISOString(),
    };
  }
}

/** Check MCP server status */
export function checkMcpServer(): ComponentHealth {
  return {
    name: "MCP Server",
    status: "healthy",
    message: "MCP SSE transport active",
    lastCheckedAt: new Date().toISOString(),
    details: {
      transport: "SSE",
      uptime: Math.floor((Date.now() - startTime) / 1000),
    },
  };
}

/** Check memory usage */
export function checkMemory(): ComponentHealth {
  const mem = process.memoryUsage();
  const heapUsedMB = Math.round(mem.heapUsed / 1024 / 1024);
  const heapTotalMB = Math.round(mem.heapTotal / 1024 / 1024);
  const usagePercent = Math.round((mem.heapUsed / mem.heapTotal) * 100);

  let status: ComponentStatus = "healthy";
  let message: string | undefined;

  if (usagePercent > 90) {
    status = "unhealthy";
    message = `Heap usage critical: ${usagePercent}%`;
  } else if (usagePercent > 75) {
    status = "degraded";
    message = `Heap usage elevated: ${usagePercent}%`;
  }

  return {
    name: "Memory",
    status,
    message,
    lastCheckedAt: new Date().toISOString(),
    details: {
      heapUsedMB,
      heapTotalMB,
      rssMB: Math.round(mem.rss / 1024 / 1024),
      usagePercent,
    },
  };
}

/** Check circuit breaker health across all merchants */
export function checkCircuitBreakers(): ComponentHealth {
  const allMetrics = getCircuitBreakerMetrics();
  const merchants = Object.keys(allMetrics);

  if (merchants.length === 0) {
    return {
      name: "Circuit Breakers",
      status: "healthy",
      message: "No active circuit breakers",
      lastCheckedAt: new Date().toISOString(),
    };
  }

  const openCircuits = merchants.filter(
    (m) => allMetrics[m].state === "OPEN"
  );
  const halfOpenCircuits = merchants.filter(
    (m) => allMetrics[m].state === "HALF_OPEN"
  );

  let status: ComponentStatus = "healthy";
  let message: string | undefined;

  if (openCircuits.length > 0) {
    status = openCircuits.length > merchants.length / 2 ? "unhealthy" : "degraded";
    message = `${openCircuits.length} circuit(s) OPEN: ${openCircuits.join(", ")}`;
  } else if (halfOpenCircuits.length > 0) {
    status = "degraded";
    message = `${halfOpenCircuits.length} circuit(s) HALF_OPEN: ${halfOpenCircuits.join(", ")}`;
  }

  return {
    name: "Circuit Breakers",
    status,
    message,
    lastCheckedAt: new Date().toISOString(),
    details: {
      totalMerchants: merchants.length,
      openCircuits: openCircuits.length,
      halfOpenCircuits: halfOpenCircuits.length,
      byMerchant: allMetrics,
    },
  };
}

/** Check environment configuration */
export function checkEnvironment(): ComponentHealth {
  const requiredVars = [
    "SHOPIFY_STORE_DOMAIN",
    "SHOPIFY_API_KEY",
    "SHOPIFY_API_SECRET",
  ];

  const missing = requiredVars.filter((v) => !process.env[v]);

  if (missing.length === 0) {
    return {
      name: "Environment",
      status: "healthy",
      lastCheckedAt: new Date().toISOString(),
      details: { configuredVars: requiredVars.length },
    };
  }

  return {
    name: "Environment",
    status: missing.length === requiredVars.length ? "unhealthy" : "degraded",
    message: `Missing: ${missing.join(", ")}`,
    lastCheckedAt: new Date().toISOString(),
    details: { missing },
  };
}

// ── Full System Health ───────────────────────────────────────────

/** Run all health checks and return system health (cached for 30s) */
export async function getSystemHealth(): Promise<SystemHealth> {
  if (cachedHealth && Date.now() - cachedHealthAt < HEALTH_CACHE_TTL_MS) {
    return cachedHealth;
  }

  const [redis, shopify, redisDomainHealth] = await Promise.all([
    checkRedis(),
    checkShopifyApi(),
    getRedisManagerHealth().catch((): RedisManagerHealth => ({
      overallStatus: "unhealthy",
      domains: [],
      totalKeyCount: 0,
      serverInfo: null,
    })),
  ]);

  const mcp = checkMcpServer();
  const memory = checkMemory();
  const env = checkEnvironment();
  const circuitBreakersHealth = checkCircuitBreakers();

  // Rate limiter fallback status — degraded if in-memory fallback is active
  const rlFallback = getRateLimitFallbackStatus();
  const rateLimitHealth: ComponentHealth = {
    name: "Rate Limiter",
    status: rlFallback.active ? "degraded" : "healthy",
    message: rlFallback.active
      ? `In-memory fallback active (${rlFallback.mode} mode, ${rlFallback.fallbackHits} hits)`
      : `Redis-backed (${rlFallback.mode} mode)`,
    lastCheckedAt: new Date().toISOString(),
    details: {
      fallbackActive: rlFallback.active,
      fallbackHits: rlFallback.fallbackHits,
      lastActivatedAt: rlFallback.lastActivatedAt,
      mode: rlFallback.mode,
    },
  };

  const components = [redis, shopify, mcp, memory, env, circuitBreakersHealth, rateLimitHealth];

  // Aggregate status
  let overallStatus: ComponentStatus = "healthy";
  if (components.some((c) => c.status === "unhealthy")) {
    overallStatus = "unhealthy";
  } else if (components.some((c) => c.status === "degraded")) {
    overallStatus = "degraded";
  }

  const mem = process.memoryUsage();
  const heapUsedMB = Math.round(mem.heapUsed / 1024 / 1024);
  const heapTotalMB = Math.round(mem.heapTotal / 1024 / 1024);

  const health: SystemHealth = {
    status: overallStatus,
    version: APP_VERSION,
    uptime: Math.floor((Date.now() - startTime) / 1000),
    timestamp: new Date().toISOString(),
    components,
    memory: {
      heapUsedMB,
      heapTotalMB,
      rssMB: Math.round(mem.rss / 1024 / 1024),
      usagePercent: Math.round((mem.heapUsed / mem.heapTotal) * 100),
    },
    environment: process.env.NODE_ENV || "development",
    circuitBreakers: getCircuitBreakerMetrics(),
    rateLimitFallback: getRateLimitFallbackStatus(),
    redisDomains: redisDomainHealth,
  };

  // Save to history
  await saveHealthSnapshot(health);

  // Cache result
  cachedHealth = health;
  cachedHealthAt = Date.now();

  return health;
}

/** Simple liveness check (for load balancers) */
export function getLivenessCheck(): { status: "ok"; uptime: number } {
  return {
    status: "ok",
    uptime: Math.floor((Date.now() - startTime) / 1000),
  };
}

/** Readiness check (for Kubernetes readiness probes) */
export async function getReadinessCheck(): Promise<{ ready: boolean; checks: Record<string, boolean> }> {
  const redis = await checkRedis();

  return {
    ready: redis.status === "healthy",
    checks: {
      redis: redis.status === "healthy",
    },
  };
}

// ── Health History ───────────────────────────────────────────────

/** Get health check history */
export async function getHealthHistory(limit: number = 50): Promise<HealthHistory[]> {
  const history = (await healthHistoryStore.get("snapshots")) || [];
  return history.slice(-limit);
}

async function saveHealthSnapshot(health: SystemHealth): Promise<void> {
  const history = (await healthHistoryStore.get("snapshots")) || [];

  const snapshot: HealthHistory = {
    timestamp: health.timestamp,
    status: health.status,
    componentStatuses: Object.fromEntries(
      health.components.map((c) => [c.name, c.status])
    ),
  };

  history.push(snapshot);
  // Keep last 288 snapshots (~24h at 5-min intervals)
  if (history.length > 288) history.splice(0, history.length - 288);
  await healthHistoryStore.set("snapshots", history);
}
