/**
 * Rate Limiting Service
 *
 * Sliding-window rate limiter backed by Redis.
 * Supports per-merchant, per-API-key, and per-IP throttling.
 */

import { getRedisClient, RedisStore } from "../cache/redisClient.js";
import { logger } from "../utils/logger.js";
import { RateLimitError } from "../errors/index.js";

// ── Types ────────────────────────────────────────────────────────

export interface RateLimitConfig {
  windowMs: number;          // Time window in milliseconds
  maxRequests: number;       // Max requests allowed in the window
  keyPrefix?: string;        // Optional prefix for grouping
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  limit: number;
  resetAt: number;           // Unix timestamp (ms) when the window resets
  retryAfterMs?: number;     // How long to wait before retrying (only if blocked)
}

export interface RateLimitEntry {
  count: number;
  windowStart: number;
  windowMs: number;
  maxRequests: number;
}

export interface RateLimitStats {
  totalChecks: number;
  totalBlocked: number;
  activeWindows: number;
  blockRate: number;         // Percentage of blocked requests
}

// ── Presets ───────────────────────────────────────────────────────

export const RATE_LIMIT_PRESETS = {
  /** Default for authenticated merchant dashboard requests */
  merchant: { windowMs: 60_000, maxRequests: 120 } as RateLimitConfig,

  /** Public API (developer keys) – stricter */
  publicApi: { windowMs: 60_000, maxRequests: 60 } as RateLimitConfig,

  /** MCP tool calls from AI agents */
  mcpTool: { windowMs: 60_000, maxRequests: 100 } as RateLimitConfig,

  /** Authentication / login endpoints */
  auth: { windowMs: 300_000, maxRequests: 15 } as RateLimitConfig,

  /** Webhook ingress from Shopify */
  webhook: { windowMs: 60_000, maxRequests: 200 } as RateLimitConfig,

  /** A2A messaging */
  a2a: { windowMs: 60_000, maxRequests: 30 } as RateLimitConfig,
} as const;

// ── Stores ───────────────────────────────────────────────────────

// Rate limit entries: TTL = 10 min (covers longest window of 5 min with margin)
const _rateLimitStore = new RedisStore<RateLimitEntry>("ratelimit", 600);
// Stats: TTL = 24 hours (daily aggregation)
const statsStore = new RedisStore<RateLimitStats>("ratelimit:stats", 86400);

// In-memory counters for stats (flushed periodically)
let memStats = { totalChecks: 0, totalBlocked: 0 };

// ── Fail-closed configuration ────────────────────────────────────
//
// RATE_LIMIT_FAIL_OPEN=true  → legacy behavior: allow when Redis is down (dev only)
// RATE_LIMIT_FAIL_OPEN=false → production default: block when Redis is down,
//                               use in-memory fallback for approximate limiting.
//
const FAIL_OPEN = process.env.RATE_LIMIT_FAIL_OPEN === "true";

// ── In-memory fallback rate limiter ──────────────────────────────
//
// When Redis is unavailable, this Map provides approximate (non-distributed)
// rate limiting. It's per-process so it won't be accurate across multiple
// instances, but it's far better than no limiting at all.
//

interface InMemoryWindow {
  count: number;
  resetAt: number; // Unix timestamp (ms)
}

const MAX_IN_MEMORY_WINDOWS = 50_000;
const inMemoryWindows = new Map<string, InMemoryWindow>();

// Track whether the fallback is currently active (for health check)
let fallbackActiveCount = 0;
let fallbackLastActivatedAt: string | null = null;

/** Expose fallback status for the health check */
export function getRateLimitFallbackStatus(): {
  active: boolean;
  fallbackHits: number;
  lastActivatedAt: string | null;
  mode: "fail-closed" | "fail-open";
} {
  return {
    active: fallbackActiveCount > 0,
    fallbackHits: fallbackActiveCount,
    lastActivatedAt: fallbackLastActivatedAt,
    mode: FAIL_OPEN ? "fail-open" : "fail-closed",
  };
}

/**
 * In-memory rate limit check — used when Redis is unavailable.
 * Not distributed, but prevents unlimited requests from a single process.
 */
function checkInMemoryRateLimit(
  key: string,
  config: RateLimitConfig,
  now: number
): RateLimitResult {
  let window = inMemoryWindows.get(key);

  // Expired or missing → start a new window
  if (!window || now >= window.resetAt) {
    // Evict oldest entries if map exceeds limit
    if (inMemoryWindows.size >= MAX_IN_MEMORY_WINDOWS) {
      const firstKey = inMemoryWindows.keys().next().value!;
      inMemoryWindows.delete(firstKey);
    }
    window = { count: 1, resetAt: now + config.windowMs };
    inMemoryWindows.set(key, window);
    return {
      allowed: true,
      remaining: config.maxRequests - 1,
      limit: config.maxRequests,
      resetAt: window.resetAt,
    };
  }

  // Increment
  window.count++;

  if (window.count > config.maxRequests) {
    memStats.totalBlocked++;
    return {
      allowed: false,
      remaining: 0,
      limit: config.maxRequests,
      resetAt: window.resetAt,
      retryAfterMs: window.resetAt - now,
    };
  }

  return {
    allowed: true,
    remaining: config.maxRequests - window.count,
    limit: config.maxRequests,
    resetAt: window.resetAt,
  };
}

// Periodic cleanup of expired in-memory windows (every 60 s)
setInterval(() => {
  const now = Date.now();
  for (const [key, win] of inMemoryWindows) {
    if (now >= win.resetAt) inMemoryWindows.delete(key);
  }
}, 60_000).unref();

// ── Lua Script for Atomic Rate Limiting ──────────────────────────
//
// SECURITY FIX: Replaces the non-atomic read-increment-write pattern
// with a single Lua script executed atomically in Redis.
// This prevents race conditions where concurrent requests could bypass limits.
//
const RATE_LIMIT_LUA = `
local key = KEYS[1]
local max_requests = tonumber(ARGV[1])
local window_ms = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
local ttl_seconds = math.ceil(window_ms / 1000) + 1

local data = redis.call('GET', key)
if data then
  local entry = cjson.decode(data)
  local window_start = tonumber(entry.windowStart)

  -- Window expired: reset
  if (now - window_start) >= window_ms then
    local new_entry = cjson.encode({count=1, windowStart=now, windowMs=window_ms, maxRequests=max_requests})
    redis.call('SETEX', key, ttl_seconds, new_entry)
    return cjson.encode({allowed=true, count=1, windowStart=now})
  end

  -- Window active: increment
  local new_count = tonumber(entry.count) + 1
  entry.count = new_count
  redis.call('SETEX', key, ttl_seconds, cjson.encode(entry))

  if new_count > max_requests then
    return cjson.encode({allowed=false, count=new_count, windowStart=window_start})
  end
  return cjson.encode({allowed=true, count=new_count, windowStart=window_start})
else
  -- No entry: create new window
  local new_entry = cjson.encode({count=1, windowStart=now, windowMs=window_ms, maxRequests=max_requests})
  redis.call('SETEX', key, ttl_seconds, new_entry)
  return cjson.encode({allowed=true, count=1, windowStart=now})
end
`;

// ── Core ─────────────────────────────────────────────────────────

/**
 * Check whether a request is allowed under the given rate limit.
 * SECURITY FIX: Uses an atomic Lua script in Redis to prevent race conditions.
 * Falls back to non-atomic mode if Redis is unavailable.
 */
export async function checkRateLimit(
  identifier: string,
  config: RateLimitConfig
): Promise<RateLimitResult> {
  const prefix = config.keyPrefix || "default";
  const key = `ratelimit:${prefix}:${identifier}`;
  const now = Date.now();

  memStats.totalChecks++;

  try {
    const client = getRedisClient();
    const resultJson = await client.eval(
      RATE_LIMIT_LUA,
      1,
      key,
      config.maxRequests,
      config.windowMs,
      now
    );

    const result = JSON.parse(resultJson as string);
    const windowStart = result.windowStart;
    const count = result.count;

    if (!result.allowed) {
      memStats.totalBlocked++;
      const resetAt = windowStart + config.windowMs;
      return {
        allowed: false,
        remaining: 0,
        limit: config.maxRequests,
        resetAt,
        retryAfterMs: resetAt - now,
      };
    }

    return {
      allowed: true,
      remaining: config.maxRequests - count,
      limit: config.maxRequests,
      resetAt: windowStart + config.windowMs,
    };
  } catch (error) {
    // Track fallback activation
    fallbackActiveCount++;
    fallbackLastActivatedAt = new Date().toISOString();

    // Fail-open mode (dev/test only): allow the request through
    if (FAIL_OPEN) {
      logger.warn(
        { error, key, mode: "fail-open" },
        "[RateLimit] Redis unavailable — FAIL_OPEN=true, allowing request"
      );
      return {
        allowed: true,
        remaining: config.maxRequests - 1,
        limit: config.maxRequests,
        resetAt: now + config.windowMs,
      };
    }

    // Fail-closed mode (production default): use in-memory fallback
    logger.warn(
      { error, key, mode: "fail-closed" },
      "[RateLimit] Redis unavailable — using in-memory fallback rate limiter"
    );
    return checkInMemoryRateLimit(key, config, now);
  }
}

// ── Convenience Wrappers ─────────────────────────────────────────

/** Rate-limit by merchant domain */
export async function checkMerchantRateLimit(
  merchantDomain: string,
  preset: RateLimitConfig = RATE_LIMIT_PRESETS.merchant
): Promise<RateLimitResult> {
  return checkRateLimit(merchantDomain, { ...preset, keyPrefix: "merchant" });
}

/** Rate-limit by API key ID */
export async function checkApiKeyRateLimit(
  keyId: string,
  maxPerMinute?: number
): Promise<RateLimitResult> {
  const config: RateLimitConfig = {
    windowMs: 60_000,
    maxRequests: maxPerMinute || RATE_LIMIT_PRESETS.publicApi.maxRequests,
    keyPrefix: "apikey",
  };
  return checkRateLimit(keyId, config);
}

/** Rate-limit by IP address */
export async function checkIpRateLimit(
  ip: string,
  preset: RateLimitConfig = RATE_LIMIT_PRESETS.auth
): Promise<RateLimitResult> {
  return checkRateLimit(ip, { ...preset, keyPrefix: "ip" });
}

/** Rate-limit MCP tool calls per agent */
export async function checkMcpRateLimit(
  merchantDomain: string,
  agentId: string
): Promise<RateLimitResult> {
  const identifier = `${merchantDomain}:${agentId}`;
  return checkRateLimit(identifier, {
    ...RATE_LIMIT_PRESETS.mcpTool,
    keyPrefix: "mcp",
  });
}

// ── Express Middleware ────────────────────────────────────────────

/**
 * Express middleware factory for rate limiting.
 * Attaches X-RateLimit-* headers and returns 429 if blocked.
 */
import type { Request, Response, NextFunction } from 'express';

export function rateLimitMiddleware(
  identifierFn: (req: Request) => string,
  config: RateLimitConfig
) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const identifier = identifierFn(req);
    const result = await checkRateLimit(identifier, config);

    // Always set rate limit headers
    res.set("X-RateLimit-Limit", String(result.limit));
    res.set("X-RateLimit-Remaining", String(result.remaining));
    res.set("X-RateLimit-Reset", String(Math.ceil(result.resetAt / 1000)));

    if (!result.allowed) {
      const retryMs = result.retryAfterMs || 1000;
      res.set("Retry-After", String(Math.ceil(retryMs / 1000)));
      return next(
        new RateLimitError(
          `Rate limit exceeded. Try again in ${Math.ceil(retryMs / 1000)} seconds.`,
          retryMs,
          { identifier }
        )
      );
    }

    next();
  };
}

// ── Stats ────────────────────────────────────────────────────────

/** Get rate limiting statistics */
export async function getRateLimitStats(): Promise<RateLimitStats> {
  const persisted = await statsStore.get("global");
  const totalChecks = (persisted?.totalChecks || 0) + memStats.totalChecks;
  const totalBlocked = (persisted?.totalBlocked || 0) + memStats.totalBlocked;

  return {
    totalChecks,
    totalBlocked,
    activeWindows: 0, // Would require scanning Redis keys
    blockRate: totalChecks > 0 ? (totalBlocked / totalChecks) * 100 : 0,
  };
}

/** Flush in-memory stats to Redis (call periodically) */
export async function flushRateLimitStats(): Promise<void> {
  if (memStats.totalChecks === 0) return;

  const persisted = await statsStore.get("global");
  await statsStore.set("global", {
    totalChecks: (persisted?.totalChecks || 0) + memStats.totalChecks,
    totalBlocked: (persisted?.totalBlocked || 0) + memStats.totalBlocked,
    activeWindows: 0,
    blockRate: 0,
  });
  memStats = { totalChecks: 0, totalBlocked: 0 };
}
