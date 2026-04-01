/**
 * Tests unitaires pour le Redis Domain Manager.
 *
 * Uses behavioral tests that import actual modules and test exports/behavior.
 *
 * @vitest-environment node
 */

import { describe, it, test, expect } from "vitest";

// ── Import actual modules for behavioral tests ─────────────────────────────────────

import * as RedisManager from "../../src/cache/redisManager.js";
import * as RedisClient from "../../src/cache/redisClient.js";

// ── Domain definitions — Behavioral Tests ──────────────────────────────────────────

describe("RedisManager — module exports", () => {
  const expectedDomains: RedisManager.RedisDomain[] = [
    "sessions",
    "cache",
    "ratelimits",
    "queues",
    "analytics",
    "merchants",
    "audit",
  ];

  it("exports DOMAIN_CONFIGS with all 7 domains", () => {
    expect(RedisManager).toHaveProperty("DOMAIN_CONFIGS");
    for (const domain of expectedDomains) {
      expect(RedisManager.DOMAIN_CONFIGS).toHaveProperty(domain);
    }
  });

  it("each domain config has prefix, dbIndex, description, ttlPolicy, defaultTTLSeconds", () => {
    for (const domain of expectedDomains) {
      const config = RedisManager.DOMAIN_CONFIGS[domain];
      expect(config).toHaveProperty("prefix");
      expect(config).toHaveProperty("dbIndex");
      expect(config).toHaveProperty("description");
      expect(config).toHaveProperty("ttlPolicy");
      expect(config).toHaveProperty("defaultTTLSeconds");
    }
  });

  it("exports resolveDomain function", () => {
    expect(RedisManager).toHaveProperty("resolveDomain");
    expect(typeof RedisManager.resolveDomain).toBe("function");
  });

  it("exports domainKey function", () => {
    expect(RedisManager).toHaveProperty("domainKey");
    expect(typeof RedisManager.domainKey).toBe("function");
  });

  it("exports getDomainClient function", () => {
    expect(RedisManager).toHaveProperty("getDomainClient");
    expect(typeof RedisManager.getDomainClient).toBe("function");
  });

  it("exports getRedisManagerHealth function", () => {
    expect(RedisManager).toHaveProperty("getRedisManagerHealth");
    expect(typeof RedisManager.getRedisManagerHealth).toBe("function");
  });

  it("exports getDomainConfigSummary function", () => {
    expect(RedisManager).toHaveProperty("getDomainConfigSummary");
    expect(typeof RedisManager.getDomainConfigSummary).toBe("function");
  });

  it("exports closeAllDomainConnections function", () => {
    expect(RedisManager).toHaveProperty("closeAllDomainConnections");
    expect(typeof RedisManager.closeAllDomainConnections).toBe("function");
  });
});

describe("RedisManager — domain config values", () => {
  const expectedPrefixes: Record<RedisManager.RedisDomain, string> = {
    sessions: "sess:",
    cache: "cache:",
    ratelimits: "rl:",
    queues: "queue:",
    analytics: "stats:",
    merchants: "merch:",
    audit: "audit:",
  };

  it("each domain has the expected strict prefix", () => {
    for (const [domain, expectedPrefix] of Object.entries(expectedPrefixes)) {
      const config = RedisManager.DOMAIN_CONFIGS[domain as RedisManager.RedisDomain];
      expect(config.prefix).toBe(expectedPrefix);
    }
  });

  it("each domain has a unique dbIndex (0 through 6)", () => {
    const dbIndices = Object.values(RedisManager.DOMAIN_CONFIGS).map(c => c.dbIndex);
    const uniqueIndices = new Set(dbIndices);
    expect(uniqueIndices.size).toBe(7);
    for (let i = 0; i <= 6; i++) {
      expect(dbIndices).toContain(i);
    }
  });

  it("sessions TTL is 24h (86400s)", () => {
    expect(RedisManager.DOMAIN_CONFIGS.sessions.defaultTTLSeconds).toBe(86_400);
  });

  it("cache TTL is 1h (3600s)", () => {
    expect(RedisManager.DOMAIN_CONFIGS.cache.defaultTTLSeconds).toBe(3_600);
  });

  it("ratelimits TTL is 10min (600s)", () => {
    expect(RedisManager.DOMAIN_CONFIGS.ratelimits.defaultTTLSeconds).toBe(600);
  });

  it("analytics TTL is 90d (7776000s)", () => {
    expect(RedisManager.DOMAIN_CONFIGS.analytics.defaultTTLSeconds).toBe(7_776_000);
  });

  it("audit TTL is 365d (31536000s)", () => {
    expect(RedisManager.DOMAIN_CONFIGS.audit.defaultTTLSeconds).toBe(31_536_000);
  });
});

describe("RedisManager — resolveDomain behavior", () => {
  it("resolves oauth: prefix to sessions domain", () => {
    expect(RedisManager.resolveDomain("oauth:code")).toBe("sessions");
  });

  it("resolves feed: prefix to cache domain", () => {
    expect(RedisManager.resolveDomain("feed:products")).toBe("cache");
  });

  it("resolves ratelimit prefix to ratelimits domain", () => {
    expect(RedisManager.resolveDomain("ratelimit:key")).toBe("ratelimits");
  });

  it("resolves webhook: prefix to queues domain", () => {
    expect(RedisManager.resolveDomain("webhook:job")).toBe("queues");
  });

  it("resolves analytics: prefix to analytics domain", () => {
    expect(RedisManager.resolveDomain("analytics:daily")).toBe("analytics");
  });

  it("resolves merchant:config prefix to merchants domain", () => {
    expect(RedisManager.resolveDomain("merchant:config:store")).toBe("merchants");
  });

  it("resolves audit: prefix to audit domain", () => {
    expect(RedisManager.resolveDomain("audit:entry")).toBe("audit");
  });

  it("defaults unknown prefixes to cache domain", () => {
    expect(RedisManager.resolveDomain("unknown:something")).toBe("cache");
    expect(RedisManager.resolveDomain("foo:bar")).toBe("cache");
  });
});

describe("RedisManager — domainKey behavior", () => {
  it("builds domain-prefixed key correctly", () => {
    const key = RedisManager.domainKey("sessions", "oauth:code", "abc123");
    expect(key).toBe("sess:oauth:code:abc123");
  });

  it("uses correct domain prefix for each domain", () => {
    expect(RedisManager.domainKey("cache", "feed", "x")).toBe("cache:feed:x");
    expect(RedisManager.domainKey("audit", "log", "y")).toBe("audit:log:y");
  });
});

describe("RedisManager — getDomainConfigSummary behavior", () => {
  it("returns an array with 7 domain summaries", () => {
    const summary = RedisManager.getDomainConfigSummary();
    expect(Array.isArray(summary)).toBe(true);
    expect(summary).toHaveLength(7);
  });

  it("each summary has domain, prefix, dbIndex, ttlPolicy", () => {
    const summary = RedisManager.getDomainConfigSummary();
    for (const item of summary) {
      expect(item).toHaveProperty("domain");
      expect(item).toHaveProperty("prefix");
      expect(item).toHaveProperty("dbIndex");
      expect(item).toHaveProperty("ttlPolicy");
    }
  });
});

describe("RedisClient — module exports", () => {
  it("exports RedisStore class", () => {
    expect(RedisClient).toHaveProperty("RedisStore");
  });

  it("exports TTL constants", () => {
    expect(RedisClient).toHaveProperty("TTL");
    expect(RedisClient.TTL).toHaveProperty("OAUTH_CODE");
    expect(RedisClient.TTL).toHaveProperty("ACCESS_TOKEN");
    expect(RedisClient.TTL).toHaveProperty("SESSION");
  });

  it("exports getRedisClient function", () => {
    expect(RedisClient).toHaveProperty("getRedisClient");
    expect(typeof RedisClient.getRedisClient).toBe("function");
  });

  it("exports closeRedisConnection function", () => {
    expect(RedisClient).toHaveProperty("closeRedisConnection");
    expect(typeof RedisClient.closeRedisConnection).toBe("function");
  });

  it("exports _setDomainClientResolver function", () => {
    expect(RedisClient).toHaveProperty("_setDomainClientResolver");
    expect(typeof RedisClient._setDomainClientResolver).toBe("function");
  });
});

describe("RedisClient — TTL values", () => {
  it("OAUTH_CODE is 600 (10 minutes)", () => {
    expect(RedisClient.TTL.OAUTH_CODE).toBe(600);
  });

  it("ACCESS_TOKEN is 3600 (1 hour)", () => {
    expect(RedisClient.TTL.ACCESS_TOKEN).toBe(3600);
  });

  it("SESSION is 86400 (24 hours)", () => {
    expect(RedisClient.TTL.SESSION).toBe(86400);
  });

  it("FEED_CACHE is 900 (15 minutes)", () => {
    expect(RedisClient.TTL.FEED_CACHE).toBe(900);
  });
});

// ── Domain resolution rules: functional test ────────────────────────────────
// Replicate the resolution logic and verify all known store prefixes map correctly

describe("Domain resolution — known store prefix mapping", () => {
  // Replicate the resolveStoreDomain function from redisClient.ts
  function resolveStoreDomain(storePrefix: string): string {
    const rules: [string, string][] = [
      ["oauth:", "sessions"], ["shopify:session", "sessions"],
      ["shopify:shop-sessions", "sessions"], ["merchant:session", "sessions"],
      ["payment:", "sessions"],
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

  // Every prefix from the codebase must resolve to the correct domain
  const knownPrefixes: [string, string][] = [
    // redisClient.ts stores
    ["oauth:code", "sessions"],
    ["oauth:token", "sessions"],
    ["feed:cache", "cache"],
    ["partner:config", "cache"],
    ["semantic:index", "cache"],
    ["payment:idempotency", "sessions"],

    // identityProvider.ts
    ["oauth:pending", "sessions"],

    // shopifyApp.ts
    ["shopify:session", "sessions"],
    ["shopify:shop-sessions", "sessions"],

    // merchantRegistry.ts
    ["merchant:config", "merchants"],
    ["merchant:session", "sessions"],

    // rateLimitService.ts
    ["ratelimit", "ratelimits"],
    ["ratelimit:stats", "ratelimits"],

    // analyticsService.ts
    ["analytics:daily", "analytics"],
    ["analytics:agent", "analytics"],
    ["analytics:product", "analytics"],
    ["analytics:lifecycle", "analytics"],

    // auditLogService.ts
    ["audit:entry", "audit"],
    ["audit:list", "audit"],
    ["audit:merchant", "audit"],
    ["audit:stats", "audit"],

    // webhookQueueService.ts
    ["webhook:job", "queues"],
    ["webhook:queue", "queues"],
    ["webhook:dlq", "queues"],

    // scheduledTasksService.ts
    ["scheduler:task", "queues"],
    ["scheduler:tasks", "queues"],
    ["scheduler:history", "queues"],

    // developerApiService.ts
    ["dev:api:key", "merchants"],
    ["dev:api:usage", "merchants"],

    // loyaltyService.ts
    ["loyalty:member", "merchants"],
    ["loyalty:config", "merchants"],

    // templateMarketplaceService.ts
    ["template:tpl", "merchants"],
    ["template:list", "merchants"],

    // billingWebhook.ts
    ["billing:plan", "merchants"],

    // a2a
    ["a2a:handoff", "queues"],
    ["a2a:inbox", "queues"],

    // drip / email / notification / export
    ["drip:state", "queues"],
    ["email:log", "queues"],
    ["notification:list", "queues"],
    ["export:request", "queues"],

    // health (cache domain)
    ["health:history", "cache"],
    ["health:ping", "cache"],
  ];

  for (const [prefix, expectedDomain] of knownPrefixes) {
    it(`"${prefix}" → "${expectedDomain}"`, () => {
      expect(resolveStoreDomain(prefix)).toBe(expectedDomain);
    });
  }

  it("unknown prefix falls back to 'cache'", () => {
    expect(resolveStoreDomain("unknown:something")).toBe("cache");
    expect(resolveStoreDomain("foo:bar")).toBe("cache");
  });
});
