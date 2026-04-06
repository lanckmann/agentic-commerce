/**
 * Merchant Registry Module
 * Re-exports all merchant services from the merchant directory for backward compatibility.
 * See src/services/merchant/ for individual module implementations.
 */

import { logger } from "../utils/logger.js";
import { evictClientFromPool } from "./merchant/clientPool.js";
import {
  registerMerchant as registerMerchantBase,
  unregisterMerchant as unregisterMerchantBase,
  getMerchantRecord as getMerchantRecordBase,
} from "./merchant/credentialManager.js";
import { MerchantRecord, normalizeDomain } from "./merchant/types.js";
import { upsertMerchant as upsertMerchantInDb } from "../database/repositories/merchantRepository.js";

// Re-export all types and functions from the modular structure
export {
  // Types
  MerchantCredentials,
  MerchantRecord,
  SessionMerchantBinding,
  MerchantAuthResult,
  normalizeDomain,
} from "./merchant/types.js";

export {
  // Credential Manager (with wrapped versions below)
  migrateUnencryptedMerchants,
} from "./merchant/credentialManager.js";

export {
  // Session Binder
  bindSessionToMerchants,
  unbindSession,
  getSessionBinding,
  authorizeMerchantAccess,
} from "./merchant/sessionBinder.js";

export {
  // Client Pool
  getCircuitBreakerMetrics,
  getMerchantCircuitBreakerMetrics,
  getShopifyClientForMerchant,
  executeWithTokenRefresh,
  evictClientFromPool,
  clearClientPool,
} from "./merchant/clientPool.js";

// Wrapped versions that handle client invalidation
export async function registerMerchant(record: MerchantRecord): Promise<void> {
  return registerMerchantBase(record, evictClientFromPool);
}

export async function unregisterMerchant(storeDomain: string): Promise<void> {
  return unregisterMerchantBase(storeDomain, evictClientFromPool);
}

export async function getMerchantRecord(storeDomain: string): Promise<MerchantRecord | null> {
  return getMerchantRecordBase(storeDomain);
}

// Dev/Test helpers
const isEnforcementDisabled =
  process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test";

export function isMerchantAuthEnforced(): boolean {
  return !isEnforcementDisabled;
}

export async function seedMerchantFromEnv(): Promise<void> {
  const storeDomain = process.env.SHOPIFY_STORE_DOMAIN;
  const accessToken = process.env.SHOPIFY_ACCESS_TOKEN;
  const storefrontAccessToken = process.env.SHOPIFY_STOREFRONT_ACCESS_TOKEN || "";

  if (!storeDomain || !accessToken) {
    logger.warn(
      "[MerchantRegistry] SHOPIFY_STORE_DOMAIN or SHOPIFY_ACCESS_TOKEN not set — skipping env seed"
    );
    return;
  }

  const domain = normalizeDomain(storeDomain);

  const record: MerchantRecord = {
    credentials: {
      storeDomain: domain,
      accessToken,
      storefrontAccessToken,
      apiVersion: process.env.SHOPIFY_API_VERSION || undefined,
    },
    authorizedAgentIds: [],
    enabled: true,
    registeredAt: new Date().toISOString(),
  };

  // Register in Redis if not already present
  const existing = await getMerchantRecord(domain);
  if (!existing) {
    await registerMerchant(record);
    logger.info({ domain }, "[MerchantRegistry] Merchant registered in Redis");
  }

  // Always persist to Postgres for health checks, audit logs, and analytics
  try {
    await upsertMerchantInDb(record);
    logger.info({ domain }, "[MerchantRegistry] Merchant persisted to database");
  } catch (err) {
    logger.warn({ domain, error: err }, "[MerchantRegistry] Failed to persist merchant to database — Redis-only mode");
  }

  logger.info(
    { domain },
    "[MerchantRegistry] Seeded merchant from environment variables"
  );
}
