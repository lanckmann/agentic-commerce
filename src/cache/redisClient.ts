import Redis, { type Redis as RedisClient } from "ioredis";

export type { RedisClient as RedisClientType };
import type { RedisDomain, RedisClientInterface, DomainClientResolver } from "../types/redis.types.js";

// Handle ESM/CJS module interop: ioredis may export default differently
const RedisModule = Redis as unknown as typeof Redis & { default?: typeof Redis };
const RedisConstructor = RedisModule.default ?? Redis;

export interface RedisConfig {
  host: string;
  port: number;
  password?: string;
  db?: number;
  keyPrefix?: string;
  tls?: boolean;
}

function detectTlsFromUrl(): boolean {
  const redisUrl = process.env.REDIS_URL || "";
  return redisUrl.startsWith("rediss://");
}

const DEFAULT_CONFIG: RedisConfig = {
  host: process.env.REDIS_HOST || "localhost",
  port: parseInt(process.env.REDIS_PORT || "6379", 10),
  password: process.env.REDIS_PASSWORD || undefined,
  db: parseInt(process.env.REDIS_DB || "0", 10),
  keyPrefix: process.env.REDIS_KEY_PREFIX || "agentic:",
  tls: process.env.REDIS_TLS === "true" || detectTlsFromUrl(),
};

let redisClient: RedisClient | null = null;

function _buildRedisClient(finalConfig: RedisConfig): RedisClient {
  const redisUrl = process.env.REDIS_URL;
  const connectionOptions = redisUrl
    ? {
        ...(new URL(redisUrl).protocol === "rediss:" ? { tls: {} } : {}),
        keyPrefix: finalConfig.keyPrefix,
      }
    : {
        host: finalConfig.host,
        port: finalConfig.port,
        password: finalConfig.password,
        db: finalConfig.db,
        keyPrefix: finalConfig.keyPrefix,
        tls: finalConfig.tls ? {} : undefined,
      };

  const sharedOpts = {
    retryStrategy: (times: number) => {
      if (times > 5) {
        process.stderr.write(`[Redis] Failed to connect after ${times} attempts\n`);
        return null;
      }
      return Math.min(times * 200, 2000);
    },
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    lazyConnect: true,
  };

  const client = redisUrl
    ? new RedisConstructor(redisUrl, { ...connectionOptions, ...sharedOpts })
    : new RedisConstructor({ ...connectionOptions, ...sharedOpts });

  client.on("error", (err: Error) => {
    process.stderr.write(`[Redis] Connection error: ${err.message}\n`);
  });

  client.on("connect", () => {
    process.stdout.write("[Redis] Connected successfully\n");
  });

  return client;
}

/**
 * Create a NEW Redis connection (not cached). Used by RedisManager to
 * create dedicated per-domain connections.
 */
export function createRedisConnection(config: Partial<RedisConfig> = {}): RedisClient {
  return _buildRedisClient({ ...DEFAULT_CONFIG, ...config });
}

export function getRedisClient(config: Partial<RedisConfig> = {}): RedisClient {
  if (redisClient) {
    return redisClient;
  }

  redisClient = _buildRedisClient({ ...DEFAULT_CONFIG, ...config });
  return redisClient;
}

export async function closeRedisConnection(): Promise<void> {
  if (redisClient) {
    await redisClient.quit();
    redisClient = null;
  }
}

export const TTL = {
  OAUTH_CODE: 600,
  ACCESS_TOKEN: 3600,
  FEED_CACHE: 900,
  SESSION: 86400,
  PARTNER_CONFIG: 3600,
  IDEMPOTENCY: 86400,
  SEMANTIC_INDEX: 86400 * 7,
} as const;

/**
 * Domain-aware Redis store.
 *
 * Each store is automatically assigned to a logical Redis domain via its
 * prefix (see RedisManager.resolveDomain). This gives us:
 *   - Strict key isolation (domain prefix prepended to every key)
 *   - Per-domain monitoring and health checks
 *   - Optional multi-db routing when REDIS_MULTI_DB=true
 *
 * Existing service code continues to work unchanged — the domain routing
 * is transparent.
 */
export class RedisStore<T> {
  /** The service-level prefix (e.g. "analytics:daily") */
  readonly prefix: string;
  readonly defaultTTL: number;
  /** The resolved logical domain (e.g. "analytics") */
  readonly domain: string;
  /** The domain prefix prepended to keys (e.g. "stats:") */
  private domainPrefix: string;

  constructor(prefix: string, defaultTTL: number = 3600) {
    this.prefix = prefix;
    this.defaultTTL = defaultTTL;

    // Lazy-resolve domain at construction time.
    // We inline the resolution here to avoid a circular import at module
    // load time (redisManager imports from redisClient).
    // The domain config map is duplicated as a lightweight lookup table.
    this.domain = resolveStoreDomain(prefix);
    this.domainPrefix = DOMAIN_PREFIX_MAP[this.domain] || "";
  }

  private getKey(key: string): string {
    return `${this.domainPrefix}${this.prefix}:${key}`;
  }

  /**
   * Get the Redis client for this store's domain.
   * In prefix-only mode returns the global client.
   * In multi-db mode routes to the domain's db index.
   */
  private getClient(): RedisClientInterface {
    // Late-bind: getDomainClient is resolved at call time to avoid
    // circular import issues at module load time.
    if (_getDomainClient) {
      return _getDomainClient(this.domain as RedisDomain);
    }
    return getRedisClient() as unknown as RedisClientInterface;
  }

  async set(key: string, value: T, ttlSeconds?: number): Promise<void> {
    const client = this.getClient();
    const serialized = JSON.stringify(value);
    const ttl = ttlSeconds ?? this.defaultTTL;

    if (ttl > 0) {
      await client.setex(this.getKey(key), ttl, serialized);
    } else {
      await client.set(this.getKey(key), serialized);
    }
  }

  async get(key: string): Promise<T | null> {
    const client = this.getClient();
    const data = await client.get(this.getKey(key));

    if (!data) {
      return null;
    }

    try {
      return JSON.parse(data) as T;
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<boolean> {
    const client = this.getClient();
    const result = await client.del(this.getKey(key));
    return result > 0;
  }

  async exists(key: string): Promise<boolean> {
    const client = this.getClient();
    const result = await client.exists(this.getKey(key));
    return result > 0;
  }

  async getTTL(key: string): Promise<number> {
    const client = this.getClient();
    return client.ttl(this.getKey(key));
  }

  /**
   * HIGH-02 FIX: Atomic Set-If-Not-Exists with TTL.
   * Uses Redis SET key value NX EX ttl to atomically claim a key.
   * Returns true if the key was set (caller wins the race), false if
   * the key already existed (another request is processing).
   */
  async setNX(key: string, value: T, ttlSeconds?: number): Promise<boolean> {
    const client = this.getClient();
    const serialized = JSON.stringify(value);
    const ttl = ttlSeconds ?? this.defaultTTL;

    // SET key value EX ttl NX — returns "OK" if set, null if key already exists
    const result = await client.set(this.getKey(key), serialized, "EX", ttl, "NX");
    return result === "OK";
  }

  async setWithTimestamp(key: string, value: T, ttlSeconds?: number): Promise<void> {
    const valueWithMeta = {
      data: value,
      createdAt: Date.now(),
      expiresAt: Date.now() + (ttlSeconds ?? this.defaultTTL) * 1000,
    };
    await this.set(key, valueWithMeta as unknown as T, ttlSeconds);
  }
}

// ── Domain resolution (inlined to avoid circular imports) ───────────────────

/**
 * Lightweight domain prefix map — mirrors DOMAIN_CONFIGS in redisManager.ts
 * but avoids importing it (which would create a circular dependency).
 */
const DOMAIN_PREFIX_MAP: Record<string, string> = {
  sessions: "sess:",
  cache: "cache:",
  ratelimits: "rl:",
  queues: "queue:",
  analytics: "stats:",
  merchants: "merch:",
  audit: "audit:",
};

/** Resolve a store prefix to its logical domain */
function resolveStoreDomain(storePrefix: string): string {
  const rules: [string, string][] = [
    // Sessions
    ["oauth:", "sessions"],
    ["shopify:session", "sessions"],
    ["shopify:shop-sessions", "sessions"],
    ["merchant:session", "sessions"],
    ["payment:", "sessions"],

    // Cache
    ["feed:", "cache"],
    ["semantic:", "cache"],
    ["partner:", "cache"],
    ["health:", "cache"],

    // Rate limits
    ["ratelimit", "ratelimits"],

    // Queues
    ["webhook:", "queues"],
    ["scheduler:", "queues"],
    ["a2a:", "queues"],
    ["drip:", "queues"],
    ["email:", "queues"],
    ["notification:", "queues"],
    ["export:", "queues"],

    // Analytics
    ["analytics:", "analytics"],

    // Merchants
    ["merchant:config", "merchants"],
    ["dev:api:", "merchants"],
    ["billing:", "merchants"],
    ["loyalty:", "merchants"],
    ["template:", "merchants"],

    // Audit
    ["audit:", "audit"],
  ];

  for (const [pattern, domain] of rules) {
    if (storePrefix.startsWith(pattern)) return domain;
  }
  return "cache"; // safe default
}

// ── Late-binding hook for RedisManager integration ──────────────────────────

/** Set by redisManager.ts at import time to wire up domain-aware routing */
let _getDomainClient: DomainClientResolver | null = null;

export function _setDomainClientResolver(fn: DomainClientResolver): void {
  _getDomainClient = fn;
}

export const oauthCodeStore = new RedisStore<{
  code: string;
  clientId: string;
  redirectUri: string;
  scope: string;
  userId: string;
  expiresAt: string;
  codeChallenge?: string;
  codeChallengeMethod?: string;
}>("oauth:code", TTL.OAUTH_CODE);

export const accessTokenStore = new RedisStore<{
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  scope: string;
  userId: string;
  clientId: string;
  issuedAt: string;
}>("oauth:token", TTL.ACCESS_TOKEN);

export const feedCacheStore = new RedisStore<{
  data: unknown;
  generatedAt: number;
  expiresAt: number;
}>("feed:cache", TTL.FEED_CACHE);

export const partnerConfigStore = new RedisStore<{
  partnerId: string;
  config: Record<string, unknown>;
}>("partner:config", TTL.PARTNER_CONFIG);

export const semanticIndexStore = new RedisStore<{
  productId: string;
  agenticDescription: unknown;
  productFacts: unknown;
  shippingPolicy: unknown;
  returnPolicy: unknown;
  warnings: string[];
  processingMetadata: {
    model: string;
    inputTokens: number;
    outputTokens: number;
    processingTimeMs: number;
  };
  indexedAt: string;
}>("semantic:index", TTL.SEMANTIC_INDEX);

export const idempotencyStore = new RedisStore<{
  orderId: string;
  orderName: string;
  status: "success" | "failed" | "pending";
  statusPageUrl: string;
  totals: {
    subtotal: { amount: string; currencyCode: string };
    tax: { amount: string; currencyCode: string } | null;
    total: { amount: string; currencyCode: string };
  };
  transactionId?: string;
  errorMessage?: string;
  processedAt: string;
}>("payment:idempotency", TTL.IDEMPOTENCY);
