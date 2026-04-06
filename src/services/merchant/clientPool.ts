/**
 * Client Pool Module
 * Single Responsibility: Manage ShopifyClient instances and circuit breakers
 */

import { LRUCache } from "../../cache/lruCache.js";
import { ShopifyClient } from "../../shopifyClient.js";
import { ShopifyConfig } from "../../types/shopify.types.js";
import { logger } from "../../utils/logger.js";
import { writeAuditLog } from "../auditLogService.js";
import {
  CircuitBreaker,
  CircuitBreakerMetrics,
  SHOPIFY_CB_CONFIG,
} from "../../lib/circuitBreaker.js";
import { MerchantCredentials, normalizeDomain } from "./types.js";
import { merchantStore, legacyPlaintextStore } from "./credentialManager.js";

// LRU cache with max 1000 entries
const clientPool = new LRUCache<string, ShopifyClient>(1000);

// Per-merchant Circuit Breaker pool
const circuitBreakerPool = new Map<string, CircuitBreaker>();

/**
 * shouldTrip predicate for Shopify circuit breakers.
 * 429s are expected rate-limit responses — they should NOT open the circuit.
 */
function shopifyShouldTrip(error: unknown): boolean {
  if (
    error &&
    typeof error === "object" &&
    "statusCode" in error &&
    typeof (error as { statusCode?: unknown }).statusCode === "number"
  ) {
    return (error as { statusCode: number }).statusCode >= 500;
  }
  if (error instanceof Error) {
    return (
      error.message.includes("ECONNRESET") ||
      error.message.includes("ETIMEDOUT") ||
      error.message.includes("fetch failed") ||
      error.message.includes("Max retries")
    );
  }
  return true;
}

function getOrCreateCircuitBreaker(domain: string): CircuitBreaker {
  let cb = circuitBreakerPool.get(domain);
  if (!cb) {
    cb = new CircuitBreaker({
      ...SHOPIFY_CB_CONFIG,
      shouldTrip: shopifyShouldTrip,
    });
    circuitBreakerPool.set(domain, cb);
  }
  return cb;
}

function buildClientFromCredentials(creds: MerchantCredentials): ShopifyClient {
  const domain = normalizeDomain(creds.storeDomain);
  const cb = getOrCreateCircuitBreaker(domain);
  const config: ShopifyConfig = {
    storeDomain: creds.storeDomain,
    accessToken: creds.accessToken,
    storefrontAccessToken: creds.storefrontAccessToken,
    apiVersion: creds.apiVersion,
  };
  return new ShopifyClient(config, cb);
}

/**
 * Get circuit breaker metrics for all merchants.
 */
export function getCircuitBreakerMetrics(): Record<string, CircuitBreakerMetrics> {
  const metrics: Record<string, CircuitBreakerMetrics> = {};
  for (const [domain, cb] of circuitBreakerPool) {
    metrics[domain] = cb.getMetrics();
  }
  return metrics;
}

/**
 * Get circuit breaker metrics for a single merchant.
 */
export function getMerchantCircuitBreakerMetrics(
  merchantDomain: string
): CircuitBreakerMetrics | null {
  const cb = circuitBreakerPool.get(normalizeDomain(merchantDomain));
  return cb ? cb.getMetrics() : null;
}

export async function getShopifyClientForMerchant(
  merchantDomain: string
): Promise<ShopifyClient | null> {
  const domain = normalizeDomain(merchantDomain);

  // Check in-memory pool first
  const cached = clientPool.get(domain);
  if (cached) {
    return cached;
  }

  // Load credentials from Redis (encrypted store, with legacy fallback)
  let record = await merchantStore.get(domain);

  // Legacy fallback: try plaintext store and auto-migrate
  if (!record) {
    record = await legacyPlaintextStore.get(domain);
    if (record) {
      logger.info(
        { domain },
        "[MerchantRegistry] Found legacy plaintext record in client loader — auto-migrating"
      );
      await merchantStore.set(domain, record);
      writeAuditLog({
        action: "credential.migrate",
        severity: "info",
        merchantDomain: domain,
        actor: "system",
        actorType: "system",
        resource: "merchant_credentials",
        details: { reason: "auto_migration_on_client_load" },
        success: true,
      }).catch((err) =>
        logger.error({ err, domain }, "[MerchantRegistry] Failed to write migration audit log")
      );
    }
  }

  if (!record || !record.enabled) {
    return null;
  }

  // Audit: credentials decrypted for client instantiation
  writeAuditLog({
    action: "credential.decrypt",
    severity: "info",
    merchantDomain: domain,
    actor: "system",
    actorType: "system",
    resource: "merchant_credentials",
    details: { operation: "getShopifyClientForMerchant" },
    success: true,
  }).catch((err) =>
    logger.error({ err, domain }, "[MerchantRegistry] Failed to write decrypt audit log")
  );

  // Log when cache is nearing capacity
  const poolSize = clientPool.size;
  if (poolSize === 999) {
    logger.warn(
      { poolSize },
      "[MerchantRegistry] ShopifyClient pool nearing capacity (1000), eviction will occur on next new entry"
    );
  }

  const client = buildClientFromCredentials(record.credentials);
  const sizeBefore = clientPool.size;
  clientPool.set(domain, client);
  if (clientPool.size < sizeBefore) {
    logger.warn(
      { domain, newPoolSize: clientPool.size },
      "[MerchantRegistry] ShopifyClient evicted from LRU pool due to capacity (1000 entries)"
    );
  }

  return client;
}

export function evictClientFromPool(merchantDomain: string): void {
  const domain = normalizeDomain(merchantDomain);
  clientPool.delete(domain);
  circuitBreakerPool.delete(domain);
}

export function clearClientPool(): void {
  clientPool.clear();
  circuitBreakerPool.clear();
}

/**
 * Execute a Shopify API operation with automatic token refresh on 401.
 * If the operation throws a ShopifyAuthError (401), the service refreshes
 * the token, evicts the stale client, and retries once with a fresh client.
 */
export async function executeWithTokenRefresh<T>(
  merchantDomain: string,
  operation: (client: ShopifyClient) => Promise<T>
): Promise<T> {
  const client = await getShopifyClientForMerchant(merchantDomain);
  if (!client) {
    throw new Error(`No merchant registered for domain: ${merchantDomain}`);
  }

  try {
    return await operation(client);
  } catch (error) {
    // Check for auth error (401) — trigger token refresh and retry
    if (
      error &&
      typeof error === "object" &&
      "name" in error &&
      (error as { name: string }).name === "ShopifyAuthError"
    ) {
      logger.info(
        { domain: merchantDomain },
        "[ClientPool] 401 received — triggering token refresh and retry"
      );

      try {
        // Lazy import to avoid circular dependency
        const { tokenRefreshService } = await import("../tokenRefreshService.js");

        if (!tokenRefreshService.isConfigured()) {
          logger.error(
            { domain: merchantDomain },
            "[ClientPool] Token refresh not configured (missing SHOPIFY_API_KEY/SECRET)"
          );
          throw error; // Re-throw original 401
        }

        await tokenRefreshService.refreshNow(merchantDomain);

        // Retry with fresh client
        const freshClient = await getShopifyClientForMerchant(merchantDomain);
        if (!freshClient) throw error;

        return await operation(freshClient);
      } catch (refreshError) {
        logger.error(
          { domain: merchantDomain, error: refreshError },
          "[ClientPool] Token refresh failed — cannot recover from 401"
        );
        throw error; // Throw original auth error
      }
    }

    throw error;
  }
}

export { clientPool, circuitBreakerPool };
