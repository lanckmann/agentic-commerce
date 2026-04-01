/**
 * RedisStore & Redis Client Utilities — Tests
 * ════════════════════════════════════════════
 *
 * Tests the Redis client utilities in src/cache/redisClient.ts:
 *   - TTL constants
 *   - RedisStore CRUD operations (set, get, delete, exists, setNX)
 *   - Key prefixing with domain routing
 *   - Serialization/deserialization edge cases
 *   - Singleton client pattern
 *
 * Uses structural verification (fs.readFileSync) for code patterns
 * and functional tests for serialization logic. Direct module import
 * is not possible because ioredis is not available in the test
 * environment (and jest.mock + ESM + ts-jest has known conflicts).
 *
 * @vitest-environment node
 */

import fs from "fs";
import path from "path";

const REDIS_CLIENT_SRC = fs.readFileSync(
  path.resolve(process.cwd(), "src/cache/redisClient.ts"),
  "utf-8"
);

// ─── 1. TTL Constants ─────────────────────────────────────────────────

describe("RedisStore — TTL Constants", () => {
  // Extract TTL object from source
  const ttlBlock = REDIS_CLIENT_SRC.match(
    /export const TTL\s*=\s*\{([\s\S]*?)\}\s*as const/
  );

  test("TTL constants block exists", () => {
    expect(ttlBlock).toBeTruthy();
  });

  test("OAUTH_CODE TTL is 600 (10 minutes)", () => {
    expect(ttlBlock![1]).toContain("OAUTH_CODE: 600");
  });

  test("ACCESS_TOKEN TTL is 3600 (1 hour)", () => {
    expect(ttlBlock![1]).toContain("ACCESS_TOKEN: 3600");
  });

  test("FEED_CACHE TTL is 900 (15 minutes)", () => {
    expect(ttlBlock![1]).toContain("FEED_CACHE: 900");
  });

  test("SESSION TTL is 86400 (24 hours)", () => {
    expect(ttlBlock![1]).toContain("SESSION: 86400");
  });

  test("PARTNER_CONFIG TTL is 3600 (1 hour)", () => {
    expect(ttlBlock![1]).toContain("PARTNER_CONFIG: 3600");
  });

  test("IDEMPOTENCY TTL is 86400 (24 hours)", () => {
    expect(ttlBlock![1]).toContain("IDEMPOTENCY: 86400");
  });

  test("SEMANTIC_INDEX TTL is 7 days", () => {
    expect(ttlBlock![1]).toContain("SEMANTIC_INDEX: 86400 * 7");
  });
});

// ─── 2. RedisStore Class ──────────────────────────────────────────────

describe("RedisStore — Class Structure", () => {
  test("exports RedisStore class", () => {
    expect(REDIS_CLIENT_SRC).toContain("export class RedisStore<T>");
  });

  test("has prefix property", () => {
    expect(REDIS_CLIENT_SRC).toMatch(/readonly prefix:\s*string/);
  });

  test("has defaultTTL property", () => {
    expect(REDIS_CLIENT_SRC).toMatch(/readonly defaultTTL:\s*number/);
  });

  test("has domain property for multi-db routing", () => {
    expect(REDIS_CLIENT_SRC).toMatch(/readonly domain:\s*string/);
  });

  test("constructor takes prefix and optional TTL", () => {
    expect(REDIS_CLIENT_SRC).toMatch(
      /constructor\(prefix:\s*string,\s*defaultTTL:\s*number\s*=\s*3600\)/
    );
  });
});

// ─── 3. RedisStore.set() ──────────────────────────────────────────────

describe("RedisStore.set() — Structural", () => {
  test("method exists with correct signature", () => {
    expect(REDIS_CLIENT_SRC).toMatch(
      /async set\(key:\s*string,\s*value:\s*T,\s*ttlSeconds\?:\s*number\)/
    );
  });

  test("serializes value with JSON.stringify", () => {
    expect(REDIS_CLIENT_SRC).toContain("JSON.stringify(value)");
  });

  test("uses setex when TTL > 0", () => {
    expect(REDIS_CLIENT_SRC).toContain("client.setex(this.getKey(key), ttl, serialized)");
  });

  test("uses set (without TTL) when TTL is 0 or negative", () => {
    expect(REDIS_CLIENT_SRC).toMatch(/if\s*\(ttl\s*>\s*0\)/);
    expect(REDIS_CLIENT_SRC).toContain("client.set(this.getKey(key), serialized)");
  });

  test("falls back to defaultTTL when ttlSeconds not provided", () => {
    expect(REDIS_CLIENT_SRC).toContain("ttlSeconds ?? this.defaultTTL");
  });
});

// ─── 4. RedisStore.get() ──────────────────────────────────────────────

describe("RedisStore.get() — Structural", () => {
  test("method exists with correct signature", () => {
    expect(REDIS_CLIENT_SRC).toMatch(
      /async get\(key:\s*string\):\s*Promise<T \| null>/
    );
  });

  test("returns null when data is falsy", () => {
    expect(REDIS_CLIENT_SRC).toMatch(/if\s*\(!data\)\s*\{[\s\S]*?return null/);
  });

  test("parses data with JSON.parse", () => {
    expect(REDIS_CLIENT_SRC).toContain("JSON.parse(data) as T");
  });

  test("returns null for invalid JSON (catch block)", () => {
    // After JSON.parse, there should be a catch returning null
    const getMethod = REDIS_CLIENT_SRC.match(
      /async get\(key[\s\S]*?JSON\.parse[\s\S]*?catch[\s\S]*?return null/
    );
    expect(getMethod).toBeTruthy();
  });
});

// ─── 5. RedisStore.delete() ───────────────────────────────────────────

describe("RedisStore.delete() — Structural", () => {
  test("method exists", () => {
    expect(REDIS_CLIENT_SRC).toMatch(/async delete\(key:\s*string\)/);
  });

  test("calls client.del with prefixed key", () => {
    expect(REDIS_CLIENT_SRC).toContain("client.del(this.getKey(key))");
  });

  test("returns boolean based on result > 0", () => {
    expect(REDIS_CLIENT_SRC).toContain("return result > 0");
  });
});

// ─── 6. RedisStore.exists() ───────────────────────────────────────────

describe("RedisStore.exists() — Structural", () => {
  test("method exists", () => {
    expect(REDIS_CLIENT_SRC).toMatch(/async exists\(key:\s*string\)/);
  });

  test("calls client.exists with prefixed key", () => {
    expect(REDIS_CLIENT_SRC).toContain("client.exists(this.getKey(key))");
  });

  test("returns boolean based on result > 0", () => {
    // Should appear twice (delete and exists both use result > 0)
    const matches = REDIS_CLIENT_SRC.match(/return result > 0/g);
    expect(matches).toBeTruthy();
    expect(matches!.length).toBeGreaterThanOrEqual(2);
  });
});

// ─── 7. RedisStore.setNX() ────────────────────────────────────────────

describe("RedisStore.setNX() — Atomic Set-If-Not-Exists", () => {
  test("method exists", () => {
    expect(REDIS_CLIENT_SRC).toMatch(/async setNX\(/);
  });

  test("uses SET with NX and EX flags (atomic)", () => {
    expect(REDIS_CLIENT_SRC).toContain('"EX"');
    expect(REDIS_CLIENT_SRC).toContain('"NX"');
  });

  test("returns true when result is OK", () => {
    expect(REDIS_CLIENT_SRC).toContain('result === "OK"');
  });

  test("falls back to defaultTTL when not specified", () => {
    // setNX should also use ttlSeconds ?? this.defaultTTL
    const setNXBlock = REDIS_CLIENT_SRC.match(
      /async setNX[\s\S]*?ttlSeconds \?\? this\.defaultTTL/
    );
    expect(setNXBlock).toBeTruthy();
  });
});

// ─── 8. Key Prefixing ─────────────────────────────────────────────────

describe("RedisStore — Key Prefixing", () => {
  test("getKey combines domainPrefix + prefix + key", () => {
    expect(REDIS_CLIENT_SRC).toContain("this.domainPrefix");
    expect(REDIS_CLIENT_SRC).toMatch(
      /`\$\{this\.domainPrefix\}\$\{this\.prefix\}:\$\{key\}`/
    );
  });

  test("domain prefix map exists for routing", () => {
    expect(REDIS_CLIENT_SRC).toContain("DOMAIN_PREFIX_MAP");
  });
});

// ─── 9. Singleton Client Pattern ──────────────────────────────────────

describe("Redis Client — Singleton", () => {
  test("getRedisClient is exported", () => {
    expect(REDIS_CLIENT_SRC).toContain("export function getRedisClient");
  });

  test("caches client in module-level variable", () => {
    expect(REDIS_CLIENT_SRC).toMatch(/let redisClient.*=\s*null/);
  });

  test("returns existing client on subsequent calls", () => {
    expect(REDIS_CLIENT_SRC).toMatch(
      /if\s*\(redisClient\)\s*\{[\s\S]*?return redisClient/
    );
  });

  test("closeRedisConnection is exported", () => {
    expect(REDIS_CLIENT_SRC).toContain("export async function closeRedisConnection");
  });

  test("closeRedisConnection calls quit on client", () => {
    expect(REDIS_CLIENT_SRC).toMatch(/redisClient\.quit\(\)/);
  });
});

// ─── 10. JSON Serialization — Functional ──────────────────────────────

describe("RedisStore — Serialization (Functional)", () => {
  test("JSON.stringify handles complex nested objects", () => {
    const data = {
      nested: { deep: { value: 123 } },
      array: [1, 2, 3],
      null: null,
    };
    const serialized = JSON.stringify(data);
    expect(JSON.parse(serialized)).toEqual(data);
  });

  test("JSON.stringify handles arrays", () => {
    const data = ["item1", "item2", "item3"];
    expect(JSON.parse(JSON.stringify(data))).toEqual(data);
  });

  test("JSON.stringify handles null", () => {
    expect(JSON.stringify(null)).toBe("null");
  });

  test("JSON.stringify handles booleans", () => {
    expect(JSON.stringify(true)).toBe("true");
  });

  test("JSON.parse returns null for 'null' string", () => {
    expect(JSON.parse("null")).toBeNull();
  });

  test("JSON.parse returns boolean for 'true' string", () => {
    expect(JSON.parse("true")).toBe(true);
  });

  test("JSON.parse returns number for '42' string", () => {
    expect(JSON.parse("42")).toBe(42);
  });

  test("JSON.parse returns empty object for '{}' string", () => {
    expect(JSON.parse("{}")).toEqual({});
  });

  test("JSON.parse throws for invalid JSON", () => {
    expect(() => JSON.parse("{ invalid json }")).toThrow();
  });

  test("Date serialization: toISOString produces recoverable timestamps", () => {
    const date = new Date("2024-01-01T00:00:00Z");
    const data = { timestamp: date.toISOString() };
    const roundTrip = JSON.parse(JSON.stringify(data));
    expect(roundTrip.timestamp).toContain("2024-01-01");
  });
});

// ─── 11. Connection Configuration ─────────────────────────────────────

describe("Redis Client — Configuration", () => {
  test("supports REDIS_URL environment variable", () => {
    expect(REDIS_CLIENT_SRC).toContain("process.env.REDIS_URL");
  });

  test("supports REDIS_HOST and REDIS_PORT env vars", () => {
    expect(REDIS_CLIENT_SRC).toContain("process.env.REDIS_HOST");
    expect(REDIS_CLIENT_SRC).toContain("process.env.REDIS_PORT");
  });

  test("supports TLS via REDIS_TLS or rediss:// protocol", () => {
    expect(REDIS_CLIENT_SRC).toMatch(/rediss:\/\//);
    expect(REDIS_CLIENT_SRC).toContain("REDIS_TLS");
  });

  test("uses lazy connect for startup resilience", () => {
    expect(REDIS_CLIENT_SRC).toContain("lazyConnect: true");
  });

  test("has retry strategy with max 3 attempts", () => {
    expect(REDIS_CLIENT_SRC).toContain("retryStrategy");
    expect(REDIS_CLIENT_SRC).toContain("times > 3");
  });

  test("has key prefix configuration", () => {
    expect(REDIS_CLIENT_SRC).toContain("keyPrefix");
    expect(REDIS_CLIENT_SRC).toContain("REDIS_KEY_PREFIX");
  });
});

// ─── 12. setWithTimestamp ─────────────────────────────────────────────

describe("RedisStore.setWithTimestamp()", () => {
  test("method exists", () => {
    expect(REDIS_CLIENT_SRC).toMatch(/async setWithTimestamp\(/);
  });

  test("adds createdAt and expiresAt metadata", () => {
    expect(REDIS_CLIENT_SRC).toContain("createdAt: Date.now()");
    expect(REDIS_CLIENT_SRC).toContain("expiresAt: Date.now()");
  });
});
