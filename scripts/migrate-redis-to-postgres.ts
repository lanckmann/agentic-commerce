#!/usr/bin/env npx ts-node
/**
 * Redis → PostgreSQL Migration Script
 * 
 * One-shot migration to transfer durable data from Redis to PostgreSQL.
 * Run this script once after setting up PostgreSQL.
 * 
 * Usage:
 *   npx ts-node scripts/migrate-redis-to-postgres.ts
 *   npx ts-node scripts/migrate-redis-to-postgres.ts --dry-run
 * 
 * Prerequisites:
 *   - PostgreSQL database running and configured (DATABASE_URL)
 *   - Redis running with existing data
 *   - Prisma migrations applied (npx prisma migrate deploy)
 */

import { getRedisClient, closeRedisConnection } from "../src/cache/redisClient.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/database/prismaClient.js";
import { decrypt, encrypt } from "../src/lib/encryption.js";
import { Decimal } from "@prisma/client/runtime/library";

const DRY_RUN = process.argv.includes("--dry-run");

interface MigrationStats {
  merchants: { migrated: number; skipped: number; errors: number };
  auditLogs: { migrated: number; skipped: number; errors: number };
  analytics: { migrated: number; skipped: number; errors: number };
  apiKeys: { migrated: number; skipped: number; errors: number };
  sessions: { migrated: number; skipped: number; errors: number };
}

const stats: MigrationStats = {
  merchants: { migrated: 0, skipped: 0, errors: 0 },
  auditLogs: { migrated: 0, skipped: 0, errors: 0 },
  analytics: { migrated: 0, skipped: 0, errors: 0 },
  apiKeys: { migrated: 0, skipped: 0, errors: 0 },
  sessions: { migrated: 0, skipped: 0, errors: 0 },
};

// ─────────────────────────────────────────────────────────────────────────────
// Utilities
// ─────────────────────────────────────────────────────────────────────────────

function log(message: string, data?: Record<string, unknown>): void {
  const prefix = DRY_RUN ? "[DRY-RUN] " : "";
  console.log(`${prefix}${message}`, data ? JSON.stringify(data) : "");
}

async function scanKeys(pattern: string): Promise<string[]> {
  const redis = getRedisClient();
  const keys: string[] = [];
  let cursor = "0";

  do {
    const [nextCursor, batch] = await redis.scan(cursor, "MATCH", pattern, "COUNT", 100);
    cursor = nextCursor;
    keys.push(...batch);
  } while (cursor !== "0");

  return keys;
}

// ─────────────────────────────────────────────────────────────────────────────
// Migrate Merchants
// ─────────────────────────────────────────────────────────────────────────────

async function migrateMerchants(): Promise<void> {
  log("Starting merchant migration...");
  const redis = getRedisClient();
  const keys = await scanKeys("agentic:merch:merchant:config:*");
  log(`Found ${keys.length} merchant keys`);

  for (const key of keys) {
    const domain = key.split(":").pop();
    if (!domain) continue;

    try {
      const raw = await redis.get(key);
      if (!raw) {
        stats.merchants.skipped++;
        continue;
      }

      // Parse merchant record (may be encrypted or plaintext JSON)
      let record: {
        credentials: {
          storeDomain: string;
          accessToken: string;
          storefrontAccessToken?: string;
          apiVersion?: string;
        };
        authorizedAgentIds: string[];
        enabled: boolean;
        registeredAt: string;
      };

      try {
        // Try parsing as JSON (plaintext)
        record = JSON.parse(raw);
      } catch {
        // Might be encrypted, try decrypting
        try {
          const decrypted = decrypt(raw);
          record = JSON.parse(decrypted);
        } catch {
          log(`  Skipping ${domain}: could not parse/decrypt`);
          stats.merchants.errors++;
          continue;
        }
      }

      if (DRY_RUN) {
        log(`  Would migrate merchant: ${domain}`);
        stats.merchants.migrated++;
        continue;
      }

      // Upsert to PostgreSQL
      await prisma.merchant.upsert({
        where: { storeDomain: domain },
        create: {
          storeDomain: domain,
          encryptedAccessToken: encrypt(record.credentials.accessToken),
          encryptedStorefrontToken: record.credentials.storefrontAccessToken
            ? encrypt(record.credentials.storefrontAccessToken)
            : null,
          apiVersion: record.credentials.apiVersion || null,
          authorizedAgentIds: record.authorizedAgentIds || [],
          enabled: record.enabled ?? true,
          registeredAt: record.registeredAt ? new Date(record.registeredAt) : new Date(),
          billingPlan: "free",
        },
        update: {
          encryptedAccessToken: encrypt(record.credentials.accessToken),
          encryptedStorefrontToken: record.credentials.storefrontAccessToken
            ? encrypt(record.credentials.storefrontAccessToken)
            : null,
          authorizedAgentIds: record.authorizedAgentIds || [],
          enabled: record.enabled ?? true,
        },
      });

      stats.merchants.migrated++;
      log(`  Migrated merchant: ${domain}`);
    } catch (error) {
      stats.merchants.errors++;
      log(`  Error migrating ${domain}: ${error}`);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Migrate Audit Logs
// ─────────────────────────────────────────────────────────────────────────────

async function migrateAuditLogs(): Promise<void> {
  log("Starting audit log migration...");
  const redis = getRedisClient();
  const keys = await scanKeys("agentic:audit:audit:entry:*");
  log(`Found ${keys.length} audit log keys`);

  // Build merchant ID lookup
  const merchantIdMap = new Map<string, string>();
  const merchants = await prisma.merchant.findMany({ select: { id: true, storeDomain: true } });
  for (const m of merchants) {
    merchantIdMap.set(m.storeDomain, m.id);
  }

  for (const key of keys) {
    try {
      const raw = await redis.get(key);
      if (!raw) {
        stats.auditLogs.skipped++;
        continue;
      }

      const entry = JSON.parse(raw) as {
        id: string;
        timestamp: string;
        action: string;
        severity: string;
        merchantDomain: string;
        actor: string;
        actorType: string;
        resource?: string;
        resourceId?: string;
        details?: Record<string, unknown>;
        ip?: string;
        userAgent?: string;
        success: boolean;
        errorMessage?: string;
        integrityHash?: string;
      };

      const merchantId = merchantIdMap.get(entry.merchantDomain);
      if (!merchantId) {
        stats.auditLogs.skipped++;
        continue;
      }

      if (DRY_RUN) {
        stats.auditLogs.migrated++;
        continue;
      }

      await prisma.auditLog.create({
        data: {
          merchantId,
          action: entry.action,
          severity: entry.severity,
          actor: entry.actor,
          actorType: entry.actorType,
          resource: entry.resource || null,
          resourceId: entry.resourceId || null,
          details: entry.details || null,
          ip: entry.ip || null,
          userAgent: entry.userAgent || null,
          success: entry.success,
          errorMessage: entry.errorMessage || null,
          integrityHash: entry.integrityHash || null,
          timestamp: new Date(entry.timestamp),
        },
      });

      stats.auditLogs.migrated++;
    } catch (error) {
      stats.auditLogs.errors++;
    }
  }

  log(`Audit logs: ${stats.auditLogs.migrated} migrated, ${stats.auditLogs.skipped} skipped, ${stats.auditLogs.errors} errors`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Migrate Analytics
// ─────────────────────────────────────────────────────────────────────────────

async function migrateAnalytics(): Promise<void> {
  log("Starting analytics migration...");
  const redis = getRedisClient();

  // Migrate daily summaries
  const dailyKeys = await scanKeys("agentic:stats:analytics:daily:*");
  log(`Found ${dailyKeys.length} daily analytics keys`);

  const merchantIdMap = new Map<string, string>();
  const merchants = await prisma.merchant.findMany({ select: { id: true, storeDomain: true } });
  for (const m of merchants) {
    merchantIdMap.set(m.storeDomain, m.id);
  }

  for (const key of dailyKeys) {
    try {
      const raw = await redis.get(key);
      if (!raw) continue;

      // Key format: agentic:stats:analytics:daily:domain:date
      const parts = key.split(":");
      const dateKey = parts.pop();
      const domain = parts.pop();
      if (!domain || !dateKey) continue;

      const merchantId = merchantIdMap.get(domain);
      if (!merchantId) {
        stats.analytics.skipped++;
        continue;
      }

      const data = JSON.parse(raw) as {
        ai_views: number;
        ai_carts: number;
        ai_orders: number;
        revenue: number;
        currency: string;
      };

      if (DRY_RUN) {
        stats.analytics.migrated++;
        continue;
      }

      await prisma.analyticsDailySummary.upsert({
        where: { merchantId_dateKey: { merchantId, dateKey } },
        create: {
          merchantId,
          dateKey,
          aiViews: data.ai_views || 0,
          aiCarts: data.ai_carts || 0,
          aiOrders: data.ai_orders || 0,
          revenue: new Decimal(data.revenue || 0),
          currency: data.currency || "USD",
        },
        update: {
          aiViews: data.ai_views || 0,
          aiCarts: data.ai_carts || 0,
          aiOrders: data.ai_orders || 0,
          revenue: new Decimal(data.revenue || 0),
        },
      });

      stats.analytics.migrated++;
    } catch (error) {
      stats.analytics.errors++;
    }
  }

  // Migrate lifecycle data
  const lifecycleKeys = await scanKeys("agentic:stats:analytics:lifecycle:*");
  for (const key of lifecycleKeys) {
    if (key.includes(":index:")) continue; // Skip index keys

    try {
      const raw = await redis.get(key);
      if (!raw) continue;

      const domain = key.split(":").pop();
      if (!domain) continue;

      const merchantId = merchantIdMap.get(domain);
      if (!merchantId) continue;

      const data = JSON.parse(raw) as {
        merchant_installed_at: string;
        first_ai_order_at: string | null;
        time_to_first_value_hours: number | null;
      };

      if (DRY_RUN) continue;

      await prisma.merchantLifecycle.upsert({
        where: { merchantId },
        create: {
          merchantId,
          installedAt: new Date(data.merchant_installed_at),
          firstAiOrderAt: data.first_ai_order_at ? new Date(data.first_ai_order_at) : null,
          timeToFirstValueHours: data.time_to_first_value_hours,
        },
        update: {
          firstAiOrderAt: data.first_ai_order_at ? new Date(data.first_ai_order_at) : null,
          timeToFirstValueHours: data.time_to_first_value_hours,
        },
      });
    } catch {
      // Continue on error
    }
  }

  log(`Analytics: ${stats.analytics.migrated} migrated, ${stats.analytics.skipped} skipped, ${stats.analytics.errors} errors`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Migrate API Keys
// ─────────────────────────────────────────────────────────────────────────────

async function migrateApiKeys(): Promise<void> {
  log("Starting API key migration...");
  const redis = getRedisClient();
  const keys = await scanKeys("agentic:merch:devapi:key:*");
  log(`Found ${keys.length} API key entries`);

  const merchantIdMap = new Map<string, string>();
  const merchants = await prisma.merchant.findMany({ select: { id: true, storeDomain: true } });
  for (const m of merchants) {
    merchantIdMap.set(m.storeDomain, m.id);
  }

  for (const key of keys) {
    try {
      const raw = await redis.get(key);
      if (!raw) continue;

      const data = JSON.parse(raw) as {
        id: string;
        merchantDomain: string;
        name: string;
        description: string;
        keyHash: string;
        keyPrefix: string;
        scopes: string[];
        rateLimitPerMinute: number;
        createdAt: string;
        lastUsedAt: string | null;
        expiresAt: string | null;
        revoked: boolean;
        revokedAt: string | null;
        totalRequests: number;
      };

      const merchantId = merchantIdMap.get(data.merchantDomain);
      if (!merchantId) {
        stats.apiKeys.skipped++;
        continue;
      }

      if (DRY_RUN) {
        stats.apiKeys.migrated++;
        continue;
      }

      // Generate lookup hash from key prefix (best effort)
      const lookupHash = `legacy_${data.keyPrefix}_${Date.now()}`;

      await prisma.apiKey.create({
        data: {
          merchantId,
          name: data.name,
          description: data.description || null,
          keyPrefix: data.keyPrefix,
          keyHash: data.keyHash,
          lookupHash,
          scopes: data.scopes,
          rateLimitPerMinute: data.rateLimitPerMinute,
          revoked: data.revoked,
          revokedAt: data.revokedAt ? new Date(data.revokedAt) : null,
          expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
          totalRequests: data.totalRequests,
          lastUsedAt: data.lastUsedAt ? new Date(data.lastUsedAt) : null,
          createdAt: new Date(data.createdAt),
        },
      });

      stats.apiKeys.migrated++;
    } catch (error) {
      stats.apiKeys.errors++;
    }
  }

  log(`API Keys: ${stats.apiKeys.migrated} migrated, ${stats.apiKeys.skipped} skipped, ${stats.apiKeys.errors} errors`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Migrate Sessions
// ─────────────────────────────────────────────────────────────────────────────

async function migrateSessions(): Promise<void> {
  log("Starting session migration...");
  const redis = getRedisClient();
  const keys = await scanKeys("agentic:sess:shopify:session:*");
  log(`Found ${keys.length} session keys`);

  const merchantIdMap = new Map<string, string>();
  const merchants = await prisma.merchant.findMany({ select: { id: true, storeDomain: true } });
  for (const m of merchants) {
    merchantIdMap.set(m.storeDomain, m.id);
  }

  for (const key of keys) {
    try {
      const raw = await redis.get(key);
      if (!raw) continue;

      const data = JSON.parse(raw) as {
        id: string;
        shop: string;
        state: string;
        isOnline: boolean;
        scope?: string;
        expires?: number;
        accessToken?: string;
        onlineAccessInfo?: string;
      };

      const merchantId = merchantIdMap.get(data.shop);
      if (!merchantId) {
        stats.sessions.skipped++;
        continue;
      }

      if (DRY_RUN) {
        stats.sessions.migrated++;
        continue;
      }

      await prisma.oAuthSession.upsert({
        where: { id: data.id },
        create: {
          id: data.id,
          merchantId,
          shop: data.shop,
          state: data.state,
          isOnline: data.isOnline,
          scope: data.scope || null,
          encryptedAccessToken: data.accessToken ? encrypt(data.accessToken) : null,
          onlineAccessInfo: data.onlineAccessInfo ? JSON.parse(data.onlineAccessInfo) : null,
          expiresAt: data.expires ? new Date(data.expires) : null,
        },
        update: {
          state: data.state,
          scope: data.scope || null,
          encryptedAccessToken: data.accessToken ? encrypt(data.accessToken) : null,
        },
      });

      stats.sessions.migrated++;
    } catch (error) {
      stats.sessions.errors++;
    }
  }

  log(`Sessions: ${stats.sessions.migrated} migrated, ${stats.sessions.skipped} skipped, ${stats.sessions.errors} errors`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Main
// ─────────────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  console.log("═══════════════════════════════════════════════════════════════");
  console.log("  Redis → PostgreSQL Migration");
  console.log("  " + (DRY_RUN ? "DRY RUN MODE (no data will be modified)" : "LIVE MODE"));
  console.log("═══════════════════════════════════════════════════════════════");
  console.log();

  try {
    // Connect to databases
    await connectDatabase();
    getRedisClient();
    log("Connected to PostgreSQL and Redis");

    // Run migrations in order (merchants first for FK references)
    await migrateMerchants();
    await migrateAuditLogs();
    await migrateAnalytics();
    await migrateApiKeys();
    await migrateSessions();

    // Print summary
    console.log();
    console.log("═══════════════════════════════════════════════════════════════");
    console.log("  Migration Summary");
    console.log("═══════════════════════════════════════════════════════════════");
    console.log(`  Merchants:   ${stats.merchants.migrated} migrated, ${stats.merchants.skipped} skipped, ${stats.merchants.errors} errors`);
    console.log(`  Audit Logs:  ${stats.auditLogs.migrated} migrated, ${stats.auditLogs.skipped} skipped, ${stats.auditLogs.errors} errors`);
    console.log(`  Analytics:   ${stats.analytics.migrated} migrated, ${stats.analytics.skipped} skipped, ${stats.analytics.errors} errors`);
    console.log(`  API Keys:    ${stats.apiKeys.migrated} migrated, ${stats.apiKeys.skipped} skipped, ${stats.apiKeys.errors} errors`);
    console.log(`  Sessions:    ${stats.sessions.migrated} migrated, ${stats.sessions.skipped} skipped, ${stats.sessions.errors} errors`);
    console.log("═══════════════════════════════════════════════════════════════");

    if (DRY_RUN) {
      console.log();
      console.log("This was a dry run. Run without --dry-run to perform actual migration.");
    }
  } finally {
    await disconnectDatabase();
    await closeRedisConnection();
  }
}

main().catch((error) => {
  console.error("Migration failed:", error);
  process.exit(1);
});
