/**
 * Encrypted Redis Store
 * ─────────────────────────────────────────────────────────────
 * A drop-in replacement for RedisStore that encrypts values at rest
 * using AES-256-GCM. Use this for any store containing PII
 * (Personally Identifiable Information).
 *
 * Domain-aware: routes through getDomainClient() like RedisStore,
 * applying the correct domain prefix for key isolation.
 *
 * Usage:
 *   const store = new EncryptedRedisStore<CustomerData>("pii:customer", 86400);
 *   await store.set("cust_123", { email: "john@example.com", name: "John" });
 *   const data = await store.get("cust_123"); // decrypted automatically
 */

import { getRedisClient, _setDomainClientResolver } from "./redisClient.js";
import { encryptPII, decryptPII } from "../lib/security.js";
import { logger } from "../utils/logger.js";
import type { RedisDomain, RedisClientInterface, DomainClientResolver } from "../types/redis.types.js";

// Same domain resolution logic as RedisStore (inlined to avoid circular imports)
const DOMAIN_PREFIX_MAP: Record<string, string> = {
  sessions: "sess:",
  cache: "cache:",
  ratelimits: "rl:",
  queues: "queue:",
  analytics: "stats:",
  merchants: "merch:",
  audit: "audit:",
};

function resolveStoreDomain(storePrefix: string): string {
  const rules: [string, string][] = [
    ["oauth:", "sessions"], ["shopify:session", "sessions"],
    ["merchant:session", "sessions"], ["payment:", "sessions"],
    ["feed:", "cache"], ["semantic:", "cache"], ["partner:", "cache"], ["health:", "cache"],
    ["ratelimit", "ratelimits"],
    ["webhook:", "queues"], ["scheduler:", "queues"], ["a2a:", "queues"],
    ["drip:", "queues"], ["email:", "queues"], ["notification:", "queues"], ["export:", "queues"],
    ["analytics:", "analytics"],
    ["merchant:config", "merchants"], ["dev:api:", "merchants"],
    ["billing:", "merchants"], ["loyalty:", "merchants"], ["template:", "merchants"],
    ["audit:", "audit"],
  ];
  for (const [pattern, domain] of rules) {
    if (storePrefix.startsWith(pattern)) return domain;
  }
  return "cache";
}

// Late-bind the domain client resolver (set by redisManager.ts)
let _getDomainClient: DomainClientResolver | null = null;

// Re-export setter so redisManager can wire both stores
export function _setEncryptedDomainClientResolver(fn: DomainClientResolver): void {
  _getDomainClient = fn;
}

export class EncryptedRedisStore<T> {
  private prefix: string;
  private defaultTTL: number;
  readonly domain: string;
  private domainPrefix: string;

  constructor(prefix: string, defaultTTL: number = 3600) {
    this.prefix = prefix;
    this.defaultTTL = defaultTTL;
    this.domain = resolveStoreDomain(prefix);
    this.domainPrefix = DOMAIN_PREFIX_MAP[this.domain] || "";
  }

  private getKey(key: string): string {
    return `${this.domainPrefix}${this.prefix}:${key}`;
  }

  private getClient(): RedisClientInterface {
    if (_getDomainClient) return _getDomainClient(this.domain as RedisDomain);
    return getRedisClient() as unknown as RedisClientInterface;
  }

  /**
   * Store an encrypted value in Redis.
   * The value is serialized to JSON, then encrypted with AES-256-GCM.
   */
  async set(key: string, value: T, ttlSeconds?: number): Promise<void> {
    const client = this.getClient();
    const json = JSON.stringify(value);
    const encrypted = encryptPII(json);
    const ttl = ttlSeconds ?? this.defaultTTL;

    if (ttl > 0) {
      await client.setex(this.getKey(key), ttl, encrypted);
    } else {
      await client.set(this.getKey(key), encrypted);
    }
  }

  /**
   * Retrieve and decrypt a value from Redis.
   * Returns null if the key doesn't exist or decryption fails.
   */
  async get(key: string): Promise<T | null> {
    const client = this.getClient();
    const encrypted = await client.get(this.getKey(key));

    if (!encrypted) return null;

    try {
      const json = decryptPII(encrypted);
      return JSON.parse(json) as T;
    } catch (error) {
      logger.error(
        { key: this.getKey(key), error },
        "[EncryptedStore] Failed to decrypt value — data may be corrupted or key rotated"
      );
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
   * Atomic Set-If-Not-Exists with encryption.
   */
  async setNX(key: string, value: T, ttlSeconds?: number): Promise<boolean> {
    const client = this.getClient();
    const json = JSON.stringify(value);
    const encrypted = encryptPII(json);
    const ttl = ttlSeconds ?? this.defaultTTL;

    const result = await client.set(this.getKey(key), encrypted, "EX", ttl, "NX");
    return result === "OK";
  }
}
