/**
 * GDPR Compliance Handlers
 * ────────────────────────────────────────────────────────────
 * Implements Shopify's mandatory GDPR webhooks:
 *   1. customers/redact   — Delete customer data
 *   2. customers/data_request — Export customer data
 *   3. shop/redact        — Delete all shop data
 *
 * Required for Shopify App Store compliance.
 * See: https://shopify.dev/docs/apps/webhooks/configuration/mandatory-webhooks
 */

import { Express, Request, Response, NextFunction } from "express";
import expressLib from "express";
import crypto from "crypto";
import { getRedisClient } from "../cache/redisClient.js";
import { logger } from "../utils/logger.js";
import { writeAuditLog } from "../services/auditLogService.js";
import { ServerAnalyticsEvents } from "../lib/analytics.js";
import { deleteMerchant } from "../database/repositories/merchantRepository.js";

// ── Types ────────────────────────────────────────────────────────

interface GDPRCustomerRedactPayload {
  shop_id: number;
  shop_domain: string;
  customer: {
    id: number;
    email: string;
    phone: string;
  };
  orders_to_redact: number[];
}

interface GDPRCustomerDataRequestPayload {
  shop_id: number;
  shop_domain: string;
  customer: {
    id: number;
    email: string;
    phone: string;
  };
  orders_requested: number[];
  data_request: {
    id: number;
  };
}

interface GDPRShopRedactPayload {
  shop_id: number;
  shop_domain: string;
}

// ── HMAC Verification ────────────────────────────────────────────

function verifyGDPRHmac(
  rawBody: Buffer,
  hmacHeader: string,
  webhookSecret: string
): boolean {
  const computed = crypto
    .createHmac("sha256", webhookSecret)
    .update(rawBody)
    .digest("base64");

  try {
    return crypto.timingSafeEqual(
      Buffer.from(hmacHeader),
      Buffer.from(computed)
    );
  } catch {
    return false;
  }
}

function gdprHmacMiddleware(webhookSecret: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const hmac = req.headers["x-shopify-hmac-sha256"] as string;
    if (!hmac) {
      res.status(401).json({ error: "Missing HMAC signature" });
      return;
    }

    const rawBody = req.body as Buffer;
    if (!Buffer.isBuffer(rawBody)) {
      res.status(400).json({ error: "Invalid request body" });
      return;
    }

    if (!verifyGDPRHmac(rawBody, hmac, webhookSecret)) {
      res.status(401).json({ error: "Invalid HMAC signature" });
      return;
    }

    try {
      // Extend request with parsed body using interface merging
      (req as Request & { parsedBody?: unknown }).parsedBody = JSON.parse(rawBody.toString("utf8"));
    } catch {
      res.status(400).json({ error: "Invalid JSON" });
      return;
    }

    next();
  };
}

// Type for request with parsed GDPR body
interface GDPRRequest extends Request {
  parsedBody?: unknown;
}

// ── Data Deletion Helpers ────────────────────────────────────────

/**
 * Delete all Redis keys matching a given pattern for a shop/customer.
 * Uses SCAN to avoid blocking Redis with KEYS command.
 */
async function deleteRedisKeysByPattern(pattern: string): Promise<number> {
  const client = getRedisClient();
  let cursor = "0";
  let deletedCount = 0;

  do {
    const [nextCursor, keys] = await client.scan(cursor, "MATCH", pattern, "COUNT", 100);
    cursor = nextCursor;

    if (keys.length > 0) {
      await client.del(...keys);
      deletedCount += keys.length;
    }
  } while (cursor !== "0");

  return deletedCount;
}

/**
 * Redact customer PII from audit logs.
 * Replaces email, IP, and personal details with "[REDACTED]".
 */
async function redactCustomerFromAuditLogs(
  shopDomain: string,
  customerId: string
): Promise<number> {
  const client = getRedisClient();
  const listKey = `agentic:audit:merchant:${shopDomain}`;
  const logIdsRaw = await client.get(listKey);

  if (!logIdsRaw) return 0;

  let logIds: string[];
  try {
    logIds = JSON.parse(logIdsRaw);
  } catch {
    return 0;
  }

  let redactedCount = 0;

  for (const logId of logIds) {
    const entryKey = `agentic:audit:entry:${logId}`;
    const entryRaw = await client.get(entryKey);
    if (!entryRaw) continue;

    try {
      const entry = JSON.parse(entryRaw);
      if (entry.actor === customerId || entry.details?.customerId === customerId) {
        entry.ip = "[REDACTED]";
        entry.userAgent = "[REDACTED]";
        if (entry.details?.email) entry.details.email = "[REDACTED]";
        if (entry.details?.customerId) entry.details.customerId = "[REDACTED]";
        if (entry.details?.customerEmail) entry.details.customerEmail = "[REDACTED]";

        await client.set(entryKey, JSON.stringify(entry), "KEEPTTL");
        redactedCount++;
      }
    } catch {
      // Skip malformed entries
    }
  }

  return redactedCount;
}

// ── Handlers ─────────────────────────────────────────────────────

/**
 * Handle customers/redact webhook.
 * Deletes all stored data for a specific customer.
 */
async function handleCustomerRedact(payload: GDPRCustomerRedactPayload): Promise<void> {
  const { shop_domain, customer } = payload;
  const customerId = String(customer.id);

  logger.info(
    { shopDomain: shop_domain, customerId },
    "[GDPR] Processing customer data deletion request"
  );

  // 1. Delete loyalty data
  const loyaltyDeleted = await deleteRedisKeysByPattern(
    `agentic:loyalty:*${customerId}*`
  );

  // 2. Delete analytics/attribution data
  const analyticsDeleted = await deleteRedisKeysByPattern(
    `agentic:analytics:*${customerId}*`
  );

  // 3. Delete A2A messages involving this customer
  const a2aDeleted = await deleteRedisKeysByPattern(
    `agentic:a2a:*${customerId}*`
  );

  // 4. Redact customer data from audit logs (don't delete logs, redact PII)
  const auditRedacted = await redactCustomerFromAuditLogs(shop_domain, customerId);

  // 5. Delete OAuth tokens for this customer
  const oauthDeleted = await deleteRedisKeysByPattern(
    `agentic:oauth:*${customerId}*`
  );

  // 6. Log the GDPR action
  await writeAuditLog({
    action: "data.delete",
    severity: "info",
    merchantDomain: shop_domain,
    actor: "system",
    actorType: "system",
    resource: "customer",
    resourceId: customerId,
    details: {
      gdprType: "customers/redact",
      deletedKeys: loyaltyDeleted + analyticsDeleted + a2aDeleted + oauthDeleted,
      redactedAuditEntries: auditRedacted,
      ordersRedacted: payload.orders_to_redact.length,
    },
    success: true,
  });

  logger.info(
    {
      shopDomain: shop_domain,
      customerId,
      loyaltyDeleted,
      analyticsDeleted,
      a2aDeleted,
      auditRedacted,
      oauthDeleted,
    },
    "[GDPR] Customer data deletion completed"
  );
}

/**
 * Handle customers/data_request webhook.
 * Returns all stored data for a customer (for data portability).
 */
async function handleCustomerDataRequest(
  payload: GDPRCustomerDataRequestPayload
): Promise<Record<string, unknown>> {
  const { shop_domain, customer, data_request } = payload;
  const customerId = String(customer.id);

  logger.info(
    { shopDomain: shop_domain, customerId, dataRequestId: data_request.id },
    "[GDPR] Processing customer data request"
  );

  const client = getRedisClient();
  const collectedData: Record<string, unknown> = {
    customer: {
      id: customer.id,
      email: customer.email,
      phone: customer.phone,
    },
    loyaltyData: null,
    analyticsData: null,
    auditEntries: [],
  };

  // 1. Collect loyalty data
  const loyaltyKey = `agentic:loyalty:member:${shop_domain}:${customerId}`;
  const loyaltyRaw = await client.get(loyaltyKey);
  if (loyaltyRaw) {
    try {
      collectedData.loyaltyData = JSON.parse(loyaltyRaw);
    } catch { /* skip */ }
  }

  // 2. Collect any audit log entries referencing this customer
  const listKey = `agentic:audit:merchant:${shop_domain}`;
  const logIdsRaw = await client.get(listKey);
  if (logIdsRaw) {
    try {
      const logIds = JSON.parse(logIdsRaw) as string[];
      const entries: unknown[] = [];
      for (const logId of logIds.slice(-100)) {
        const entryRaw = await client.get(`agentic:audit:entry:${logId}`);
        if (entryRaw) {
          const entry = JSON.parse(entryRaw);
          if (entry.actor === customerId || entry.details?.customerId === customerId) {
            entries.push(entry);
          }
        }
      }
      collectedData.auditEntries = entries;
    } catch { /* skip */ }
  }

  await writeAuditLog({
    action: "data.export",
    severity: "info",
    merchantDomain: shop_domain,
    actor: "system",
    actorType: "system",
    resource: "customer",
    resourceId: customerId,
    details: { gdprType: "customers/data_request", dataRequestId: data_request.id },
    success: true,
  });

  logger.info(
    { shopDomain: shop_domain, customerId, dataRequestId: data_request.id },
    "[GDPR] Customer data request completed"
  );

  return collectedData;
}

/**
 * Handle shop/redact webhook.
 * Deletes ALL stored data for an uninstalled shop (48h after uninstall).
 */
async function handleShopRedact(payload: GDPRShopRedactPayload): Promise<void> {
  const { shop_domain } = payload;

  logger.info({ shopDomain: shop_domain }, "[GDPR] Processing shop data deletion request");

  // Track app uninstall for AARRR churn metrics
  ServerAnalyticsEvents.appUninstalled(shop_domain);

  // 1. Delete ALL data for this shop domain across all Redis stores
  const prefixes = [
    "agentic:loyalty:",
    "agentic:analytics:",
    "agentic:audit:",
    "agentic:devapi:",
    "agentic:a2a:",
    "agentic:export:",
    "agentic:ratelimit:",
    "agentic:semantic:",
    "agentic:feed:",
    "agentic:oauth:",
    "agentic:partner:",
    "agentic:webhook:",
    "agentic:notification:",
    "agentic:health:",
    "agentic:template:",
    "agentic:scheduler:",
    // Additional keys not covered by the original 16 prefixes
    "agentic:merchant:",
    "agentic:uninstalled:",
  ];

  let totalDeleted = 0;

  for (const prefix of prefixes) {
    const count = await deleteRedisKeysByPattern(`${prefix}*${shop_domain}*`);
    totalDeleted += count;
  }

  // 2. Clean up session keys and plan cache (different key patterns)
  try {
    const client = getRedisClient();

    // Delete Shopify session index and individual sessions
    const sessionIndexKey = `shopify:shop-sessions:${shop_domain}`;
    const sessionIdsRaw = await client.get(sessionIndexKey);
    if (sessionIdsRaw) {
      try {
        const sessionIds: string[] = JSON.parse(sessionIdsRaw);
        for (const sid of sessionIds) {
          await client.del(`shopify:session:${sid}`);
          totalDeleted++;
        }
      } catch { /* best effort */ }
      await client.del(sessionIndexKey);
      totalDeleted++;
    }

    // Delete merchant plan cache
    const planCacheKey = `merchant:plan:${shop_domain}`;
    const planDeleted = await client.del(planCacheKey);
    totalDeleted += planDeleted;
  } catch (error) {
    logger.warn({ error, shop: shop_domain }, "[GDPR] Failed to clean session/plan cache keys");
  }

  // 3. Delete Postgres merchant data (cascades to audit logs, billing records, etc.)
  try {
    const deleted = await deleteMerchant(shop_domain);
    if (deleted) {
      logger.info({ shopDomain: shop_domain }, "[GDPR] Postgres merchant data deleted (cascade)");
    }
  } catch (error) {
    logger.warn({ error, shop: shop_domain }, "[GDPR] Failed to delete Postgres merchant data (may not exist)");
  }

  logger.info(
    { shopDomain: shop_domain, totalRedisDeleted: totalDeleted },
    "[GDPR] Shop data deletion completed"
  );
}

// ── Route Setup ──────────────────────────────────────────────────

export function setupGDPRHandlers(app: Express, webhookSecret: string): void {
  const hmac = gdprHmacMiddleware(webhookSecret);
  const rawParser = expressLib.raw({ type: "application/json" });

  // POST /api/webhooks/gdpr/customers-redact
  app.post("/api/webhooks/gdpr/customers-redact", rawParser, hmac, async (req: Request, res: Response) => {
    res.status(200).json({ status: "accepted" });

    const payload = (req as GDPRRequest).parsedBody as GDPRCustomerRedactPayload;
    try {
      await handleCustomerRedact(payload);
    } catch (error) {
      logger.error({ error }, "[GDPR] Failed to process customer redact");
    }
  });

  // POST /api/webhooks/gdpr/customers-data-request
  app.post("/api/webhooks/gdpr/customers-data-request", rawParser, hmac, async (req: Request, res: Response) => {
    const payload = (req as GDPRRequest).parsedBody as GDPRCustomerDataRequestPayload;
    try {
      const data = await handleCustomerDataRequest(payload);
      res.status(200).json({ status: "accepted", data });
    } catch (error) {
      logger.error({ error }, "[GDPR] Failed to process customer data request");
      res.status(200).json({ status: "accepted" });
    }
  });

  // POST /api/webhooks/gdpr/shop-redact
  app.post("/api/webhooks/gdpr/shop-redact", rawParser, hmac, async (req: Request, res: Response) => {
    res.status(200).json({ status: "accepted" });

    const payload = (req as GDPRRequest).parsedBody as GDPRShopRedactPayload;
    try {
      await handleShopRedact(payload);
    } catch (error) {
      logger.error({ error }, "[GDPR] Failed to process shop redact");
    }
  });

  logger.info("[GDPR] GDPR compliance handlers registered");
}
