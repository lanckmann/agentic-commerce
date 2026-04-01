#!/usr/bin/env npx tsx
/* eslint-disable no-console */
/**
 * Encryption Key Rotation Script
 * ─────────────────────────────────────────────────────────────
 * 
 * This script migrates all encrypted PII data from the old encryption key
 * to a new encryption key. It also upgrades legacy format (packed base64)
 * to the new format (salt:iv:ciphertext:authTag).
 * 
 * USAGE:
 *   1. Set PII_ENCRYPTION_KEY to the NEW key
 *   2. Set PII_ENCRYPTION_KEY_PREVIOUS to the OLD key
 *   3. Run: npx tsx src/scripts/rotate-encryption-key.ts [--dry-run]
 * 
 * OPTIONS:
 *   --dry-run    Preview changes without writing to Redis
 *   --verbose    Show detailed progress for each key
 *   --batch=N    Process N keys at a time (default: 100)
 * 
 * PREREQUISITES:
 *   - Redis must be accessible
 *   - Both old and new encryption keys must be configured
 *   - Recommend running during low-traffic period
 * 
 * ROLLBACK:
 *   If migration fails, swap PII_ENCRYPTION_KEY and PII_ENCRYPTION_KEY_PREVIOUS
 *   and run the script again.
 */

import { config } from "dotenv";
config();

import { 
  encryptPII, 
  decryptPII, 
  needsMigration, 
  clearKeyCache 
} from "../lib/security.js";
import { logger } from "../utils/logger.js";

// Redis patterns that may contain encrypted PII
const ENCRYPTED_KEY_PATTERNS = [
  "agentic:oauth:*",
  "agentic:session:*",
  "agentic:merchant:config:*",
  "agentic:pii:*",
];

// Fields within Redis hashes/JSON that contain encrypted data
const ENCRYPTED_FIELDS = [
  "accessToken",
  "refreshToken",
  "apiKey",
  "encryptedCredentials",
  "customerEmail",
  "customerPhone",
];

interface MigrationStats {
  totalKeys: number;
  migratedKeys: number;
  skippedKeys: number;
  errorKeys: number;
  legacyFormatMigrated: number;
  keyRotationMigrated: number;
}

interface MigrationOptions {
  dryRun: boolean;
  verbose: boolean;
  batchSize: number;
}

async function getRedisClient() {
  const { getRedisClient: getClient } = await import("../cache/redisClient.js");
  return getClient();
}

/**
 * Scan Redis for keys matching a pattern.
 */
async function* scanKeys(redis: Awaited<ReturnType<typeof getRedisClient>>, pattern: string): AsyncGenerator<string> {
  let cursor = "0";
  do {
    const [nextCursor, keys] = await redis.scan(cursor, "MATCH", pattern, "COUNT", 100);
    cursor = nextCursor;
    for (const key of keys) {
      yield key;
    }
  } while (cursor !== "0");
}

/**
 * Try to migrate a single encrypted value.
 * Returns { migrated: boolean, newValue?: string, reason?: string }
 */
function migrateValue(
  encryptedValue: string
): { migrated: boolean; newValue?: string; reason?: string; type?: "legacy" | "rotation" } {
  try {
    // Check if it's actually encrypted (base64 or new format)
    if (!encryptedValue || encryptedValue.length < 20) {
      return { migrated: false, reason: "value too short to be encrypted" };
    }

    const isLegacy = needsMigration(encryptedValue);
    
    // Decrypt with current or previous key
    const plaintext = decryptPII(encryptedValue);
    
    // Re-encrypt with current key in new format
    const newEncrypted = encryptPII(plaintext);
    
    // Check if value actually changed
    if (newEncrypted === encryptedValue) {
      return { migrated: false, reason: "already using current key and format" };
    }
    
    return { 
      migrated: true, 
      newValue: newEncrypted,
      type: isLegacy ? "legacy" : "rotation"
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return { migrated: false, reason: `decryption failed: ${msg}` };
  }
}

/**
 * Process a Redis key and migrate any encrypted fields.
 */
async function processKey(
  redis: Awaited<ReturnType<typeof getRedisClient>>,
  key: string,
  options: MigrationOptions,
  stats: MigrationStats
): Promise<void> {
  try {
    const type = await redis.type(key);
    
    if (type === "string") {
      const value = await redis.get(key);
      if (!value) return;
      
      const result = migrateValue(value);
      if (result.migrated && result.newValue) {
        if (options.verbose) {
          logger.info({ key, type: result.type }, `[Migration] Migrating string key`);
        }
        if (!options.dryRun) {
          const ttl = await redis.ttl(key);
          if (ttl > 0) {
            await redis.setex(key, ttl, result.newValue);
          } else {
            await redis.set(key, result.newValue);
          }
        }
        stats.migratedKeys++;
        if (result.type === "legacy") stats.legacyFormatMigrated++;
        if (result.type === "rotation") stats.keyRotationMigrated++;
      } else {
        stats.skippedKeys++;
      }
      return;
    }
    
    if (type === "hash") {
      const fields = await redis.hgetall(key);
      let anyMigrated = false;
      
      for (const [field, value] of Object.entries(fields)) {
        // Only process fields that are known to be encrypted
        if (!ENCRYPTED_FIELDS.some(ef => field.toLowerCase().includes(ef.toLowerCase()))) {
          continue;
        }
        
        const result = migrateValue(value);
        if (result.migrated && result.newValue) {
          if (options.verbose) {
            logger.info({ key, field, type: result.type }, `[Migration] Migrating hash field`);
          }
          if (!options.dryRun) {
            await redis.hset(key, field, result.newValue);
          }
          anyMigrated = true;
          if (result.type === "legacy") stats.legacyFormatMigrated++;
          if (result.type === "rotation") stats.keyRotationMigrated++;
        }
      }
      
      if (anyMigrated) {
        stats.migratedKeys++;
      } else {
        stats.skippedKeys++;
      }
      return;
    }
    
    // For other types (list, set, zset), skip for now
    stats.skippedKeys++;
    
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    logger.error({ key, error: msg }, `[Migration] Error processing key`);
    stats.errorKeys++;
  }
}

/**
 * Main migration function.
 */
async function runMigration(options: MigrationOptions): Promise<MigrationStats> {
  const stats: MigrationStats = {
    totalKeys: 0,
    migratedKeys: 0,
    skippedKeys: 0,
    errorKeys: 0,
    legacyFormatMigrated: 0,
    keyRotationMigrated: 0,
  };

  // Validate environment
  const currentKey = process.env.PII_ENCRYPTION_KEY || process.env.ENCRYPTION_SECRET;
  const previousKey = process.env.PII_ENCRYPTION_KEY_PREVIOUS;
  
  if (!currentKey) {
    throw new Error(
      "PII_ENCRYPTION_KEY (or ENCRYPTION_SECRET) must be set to the NEW encryption key"
    );
  }
  
  logger.info({
    dryRun: options.dryRun,
    hasPreviousKey: !!previousKey,
    batchSize: options.batchSize,
  }, "[Migration] Starting encryption key rotation");
  
  if (!previousKey) {
    logger.warn(
      "[Migration] PII_ENCRYPTION_KEY_PREVIOUS not set. " +
      "Only legacy format migration will be performed (no key rotation)."
    );
  }

  // Clear key cache to ensure fresh key derivation
  clearKeyCache();

  const redis = await getRedisClient();
  
  // Process each pattern
  for (const pattern of ENCRYPTED_KEY_PATTERNS) {
    logger.info({ pattern }, `[Migration] Scanning pattern`);
    
    let batchCount = 0;
    const batch: string[] = [];
    
    for await (const key of scanKeys(redis, pattern)) {
      batch.push(key);
      stats.totalKeys++;
      
      if (batch.length >= options.batchSize) {
        await Promise.all(batch.map(k => processKey(redis, k, options, stats)));
        batch.length = 0;
        batchCount++;
        
        if (batchCount % 10 === 0) {
          logger.info({ 
            processed: stats.totalKeys,
            migrated: stats.migratedKeys,
            errors: stats.errorKeys 
          }, "[Migration] Progress");
        }
      }
    }
    
    // Process remaining keys in batch
    if (batch.length > 0) {
      await Promise.all(batch.map(k => processKey(redis, k, options, stats)));
    }
  }

  return stats;
}

/**
 * Parse command line arguments.
 */
function parseArgs(): MigrationOptions {
  const args = process.argv.slice(2);
  
  const options: MigrationOptions = {
    dryRun: args.includes("--dry-run"),
    verbose: args.includes("--verbose"),
    batchSize: 100,
  };
  
  const batchArg = args.find(a => a.startsWith("--batch="));
  if (batchArg) {
    const size = parseInt(batchArg.split("=")[1], 10);
    if (!isNaN(size) && size > 0) {
      options.batchSize = size;
    }
  }
  
  return options;
}

/**
 * Entry point.
 */
async function main(): Promise<void> {
  const options = parseArgs();
  
  console.log("═══════════════════════════════════════════════════════════════");
  console.log("  ENCRYPTION KEY ROTATION SCRIPT");
  console.log("═══════════════════════════════════════════════════════════════");
  console.log(`  Mode:       ${options.dryRun ? "DRY RUN (no changes)" : "LIVE"}`);
  console.log(`  Batch Size: ${options.batchSize}`);
  console.log(`  Verbose:    ${options.verbose}`);
  console.log("═══════════════════════════════════════════════════════════════\n");
  
  if (!options.dryRun) {
    console.log("⚠️  WARNING: This will modify encrypted data in Redis!");
    console.log("    Press Ctrl+C within 5 seconds to abort...\n");
    await new Promise(resolve => setTimeout(resolve, 5000));
  }

  try {
    const stats = await runMigration(options);
    
    console.log("\n═══════════════════════════════════════════════════════════════");
    console.log("  MIGRATION COMPLETE");
    console.log("═══════════════════════════════════════════════════════════════");
    console.log(`  Total Keys Scanned:     ${stats.totalKeys}`);
    console.log(`  Keys Migrated:          ${stats.migratedKeys}`);
    console.log(`  - Legacy Format:        ${stats.legacyFormatMigrated}`);
    console.log(`  - Key Rotation:         ${stats.keyRotationMigrated}`);
    console.log(`  Keys Skipped:           ${stats.skippedKeys}`);
    console.log(`  Errors:                 ${stats.errorKeys}`);
    console.log("═══════════════════════════════════════════════════════════════");
    
    if (options.dryRun) {
      console.log("\n📋 This was a DRY RUN. No changes were made.");
      console.log("   Run without --dry-run to apply changes.\n");
    } else if (stats.migratedKeys > 0) {
      console.log("\n✅ Migration successful!");
      console.log("   Next steps:");
      console.log("   1. Verify application functionality");
      console.log("   2. After confirming, remove PII_ENCRYPTION_KEY_PREVIOUS");
      console.log("   3. Store the new key securely\n");
    }
    
    process.exit(stats.errorKeys > 0 ? 1 : 0);
    
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(`\n❌ Migration failed: ${msg}`);
    process.exit(1);
  }
}

main();
