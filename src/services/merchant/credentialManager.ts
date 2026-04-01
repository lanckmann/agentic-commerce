/**
 * Credential Manager Module
 * Single Responsibility: Manage merchant credentials (CRUD operations)
 */

import { RedisStore, getRedisClient } from "../../cache/redisClient.js";
import { EncryptedRedisStore } from "../../cache/encryptedRedisStore.js";
import { logger } from "../../utils/logger.js";
import { ValidationError } from "../../errors/index.js";
import { recordMerchantInstall } from "../analyticsService.js";
import { writeAuditLog } from "../auditLogService.js";
import { MerchantRecord, normalizeDomain } from "./types.js";

const MERCHANT_TTL = 86400 * 30; // 30 days

// Merchant credentials are encrypted at rest (AES-256-GCM)
const merchantStore = new EncryptedRedisStore<MerchantRecord>(
  "merchant:config",
  MERCHANT_TTL
);

// Legacy plaintext store — used ONLY for migration
const legacyPlaintextStore = new RedisStore<MerchantRecord>(
  "merchant:config",
  MERCHANT_TTL
);

// Strict Shopify domain validation to prevent SSRF
const SHOPIFY_DOMAIN_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/;

export async function registerMerchant(
  record: MerchantRecord,
  onClientInvalidate?: (domain: string) => void
): Promise<void> {
  const domain = normalizeDomain(record.credentials.storeDomain);

  if (!SHOPIFY_DOMAIN_REGEX.test(domain)) {
    const errorMsg = `Invalid Shopify domain: '${domain}'. Must match *.myshopify.com`;
    logger.error({ domain }, `[MerchantRegistry] ${errorMsg}`);
    throw new ValidationError(errorMsg, { field: "storeDomain", domain });
  }

  await merchantStore.set(domain, record);
  
  // Invalidate cached client so next request picks up new credentials
  if (onClientInvalidate) {
    onClientInvalidate(domain);
  }
  
  logger.info(
    { domain, agentCount: record.authorizedAgentIds.length },
    "[MerchantRegistry] Merchant registered"
  );

  // Track lifecycle: record merchant install timestamp (idempotent)
  recordMerchantInstall(domain).catch((err) =>
    logger.error({ err, domain }, "[MerchantRegistry] Failed to record lifecycle install")
  );
}

export async function unregisterMerchant(
  storeDomain: string,
  onClientInvalidate?: (domain: string) => void
): Promise<void> {
  const domain = normalizeDomain(storeDomain);
  await merchantStore.delete(domain);
  if (onClientInvalidate) {
    onClientInvalidate(domain);
  }
  logger.info({ domain }, "[MerchantRegistry] Merchant unregistered");
}

export async function getMerchantRecord(
  storeDomain: string
): Promise<MerchantRecord | null> {
  const domain = normalizeDomain(storeDomain);

  // Try encrypted store first
  let record = await merchantStore.get(domain);

  // Legacy fallback: auto-migrate plaintext records
  if (!record) {
    record = await legacyPlaintextStore.get(domain);
    if (record) {
      logger.info(
        { domain },
        "[MerchantRegistry] Found legacy plaintext record — auto-migrating to encrypted store"
      );
      await merchantStore.set(domain, record);
      writeAuditLog({
        action: "credential.migrate",
        severity: "info",
        merchantDomain: domain,
        actor: "system",
        actorType: "system",
        resource: "merchant_credentials",
        details: { reason: "auto_migration_on_read" },
        success: true,
      }).catch((err) =>
        logger.error({ err, domain }, "[MerchantRegistry] Failed to write migration audit log")
      );
    }
  }

  // Audit log: credential decrypted
  if (record) {
    writeAuditLog({
      action: "credential.decrypt",
      severity: "info",
      merchantDomain: domain,
      actor: "system",
      actorType: "system",
      resource: "merchant_credentials",
      details: { operation: "getMerchantRecord" },
      success: true,
    }).catch((err) =>
      logger.error({ err, domain }, "[MerchantRegistry] Failed to write decrypt audit log")
    );
  }

  return record;
}

export async function migrateUnencryptedMerchants(): Promise<{
  migrated: number;
  skipped: number;
  errors: number;
}> {
  const client = getRedisClient();
  const prefix = "merchant:config:";
  let cursor = "0";
  let migrated = 0;
  let skipped = 0;
  let errors = 0;

  logger.info("[MerchantRegistry] Starting one-shot encryption migration scan…");

  do {
    const [nextCursor, keys] = await client.scan(cursor, "MATCH", `${prefix}*`, "COUNT", 100);
    cursor = nextCursor;

    for (const fullKey of keys) {
      const domain = fullKey.replace(prefix, "");
      try {
        const raw = await client.get(fullKey);
        if (!raw) {
          skipped++;
          continue;
        }

        let isPlaintext = false;
        try {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object" && parsed.credentials) {
            isPlaintext = true;
          }
        } catch {
          skipped++;
          continue;
        }

        if (isPlaintext) {
          const record = JSON.parse(raw) as MerchantRecord;
          await merchantStore.set(domain, record);
          migrated++;

          writeAuditLog({
            action: "credential.migrate",
            severity: "info",
            merchantDomain: domain,
            actor: "system",
            actorType: "system",
            resource: "merchant_credentials",
            details: { reason: "one_shot_migration" },
            success: true,
          }).catch((err) =>
            logger.error({ err, domain }, "[MerchantRegistry] Failed to write migration audit log")
          );

          logger.info({ domain }, "[MerchantRegistry] Migrated plaintext record to encrypted");
        } else {
          skipped++;
        }
      } catch (err) {
        errors++;
        logger.error(
          { err, domain },
          "[MerchantRegistry] Error migrating merchant record"
        );
      }
    }
  } while (cursor !== "0");

  logger.info(
    { migrated, skipped, errors },
    "[MerchantRegistry] One-shot encryption migration complete"
  );

  return { migrated, skipped, errors };
}

export { merchantStore, legacyPlaintextStore };
