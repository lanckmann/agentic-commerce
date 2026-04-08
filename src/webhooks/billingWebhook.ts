/**
 * APP_SUBSCRIPTIONS_UPDATE Webhook Handler
 * ─────────────────────────────────────────
 * Listens for real-time billing plan changes from Shopify.
 * When a merchant upgrades, downgrades, or cancels their subscription,
 * Shopify fires this webhook and we update our cached plan info in Redis.
 *
 * This ensures the dashboard and feature flags always reflect the
 * merchant's current plan without needing to poll the Shopify Billing API.
 */

import crypto from "crypto";
import { Request, Response, Express } from "express";
import expressLib from "express";
import { logger } from "../utils/logger.js";
import { RedisStore } from "../cache/redisClient.js";
import { PlanSlug, getPlanByName, PLANS } from "../billing/hybridBillingService.js";
import { getRequiredSecret, isProduction } from "../lib/envValidator.js";
import { ServerAnalyticsEvents } from "../lib/analytics.js";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface AppSubscriptionUpdatePayload {
  app_subscription: {
    admin_graphql_api_id: string;
    name: string;
    status: "ACTIVE" | "CANCELLED" | "DECLINED" | "EXPIRED" | "FROZEN" | "PENDING";
    admin_graphql_api_shop_id: string;
    created_at: string;
    updated_at: string;
    currency: string;
    capped_amount: string;
  };
}

export interface MerchantPlanCache {
  planSlug: PlanSlug;
  planName: string;
  status: string;
  updatedAt: string;
  shopifySubscriptionId: string;
}

// ─── Redis Store for Plan Cache ──────────────────────────────────────────────

const planCacheStore = new RedisStore<MerchantPlanCache>(
  "merchant:plan",
  86400 * 30 // 30 days TTL
);

/**
 * Get the cached plan for a merchant. Falls back to "free" if not cached.
 */
export async function getCachedMerchantPlan(shopDomain: string): Promise<PlanSlug> {
  try {
    const cached = await planCacheStore.get(shopDomain);
    if (cached && cached.status === "ACTIVE") {
      return cached.planSlug;
    }
    return "free";
  } catch (error) {
    logger.warn({ error, shop: shopDomain }, "[BillingWebhook] Failed to read plan cache, defaulting to free");
    return "free";
  }
}

/**
 * Update the cached plan for a merchant.
 */
export async function setCachedMerchantPlan(
  shopDomain: string,
  plan: MerchantPlanCache
): Promise<void> {
  try {
    await planCacheStore.set(shopDomain, plan);
    logger.info(
      { shop: shopDomain, plan: plan.planSlug, status: plan.status },
      "[BillingWebhook] Plan cache updated"
    );
  } catch (error) {
    logger.error({ error, shop: shopDomain }, "[BillingWebhook] Failed to update plan cache");
  }
}

// ─── HMAC Verification ──────────────────────────────────────────────────────

function verifyWebhookHmac(rawBody: Buffer, hmacHeader: string, secret: string): boolean {
  const computed = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("base64");

  try {
    return crypto.timingSafeEqual(Buffer.from(hmacHeader), Buffer.from(computed));
  } catch {
    return false;
  }
}

// ─── Resolve Plan from Subscription Name ─────────────────────────────────────

function resolvePlanSlug(subscriptionName: string): PlanSlug {
  // Try exact match first
  const matched = getPlanByName(subscriptionName);
  if (matched) return matched.slug;

  // Fuzzy match: check if the subscription name contains a known plan name
  const nameLower = subscriptionName.toLowerCase();
  if (nameLower.includes("enterprise")) return "enterprise";
  if (nameLower.includes("growth")) return "growth";
  if (nameLower.includes("starter")) return "starter";

  logger.warn(
    { subscriptionName },
    "[BillingWebhook] Could not resolve plan from subscription name, defaulting to free"
  );
  return "free";
}

// ─── Webhook Handler ─────────────────────────────────────────────────────────

async function processSubscriptionUpdate(
  shopDomain: string,
  payload: AppSubscriptionUpdatePayload
): Promise<void> {
  const sub = payload.app_subscription;
  const planSlug = resolvePlanSlug(sub.name);

  // Get previous plan for comparison
  const previousPlan = await getCachedMerchantPlan(shopDomain);
  const previousPlanPrice = PLANS[previousPlan]?.amount || 0;
  const newPlanPrice = PLANS[planSlug]?.amount || 0;

  const planCache: MerchantPlanCache = {
    planSlug,
    planName: sub.name,
    status: sub.status,
    updatedAt: sub.updated_at || new Date().toISOString(),
    shopifySubscriptionId: sub.admin_graphql_api_id,
  };

  await setCachedMerchantPlan(shopDomain, planCache);

  // Track plan changes for AARRR Revenue metrics
  if (sub.status === "ACTIVE" && previousPlan !== planSlug) {
    if (newPlanPrice > previousPlanPrice) {
      // Upgrade
      ServerAnalyticsEvents.planUpgraded(shopDomain, previousPlan, planSlug, newPlanPrice);
      logger.info(
        { shop: shopDomain, from: previousPlan, to: planSlug },
        "[BillingWebhook] Plan upgraded"
      );
    } else if (newPlanPrice < previousPlanPrice) {
      // Downgrade
      ServerAnalyticsEvents.planDowngraded(shopDomain, previousPlan, planSlug, newPlanPrice);
      logger.info(
        { shop: shopDomain, from: previousPlan, to: planSlug },
        "[BillingWebhook] Plan downgraded"
      );
    }
  }

  // If the subscription was cancelled/declined/expired/frozen, set plan to free
  if (["CANCELLED", "DECLINED", "EXPIRED", "FROZEN"].includes(sub.status)) {
    const freePlan: MerchantPlanCache = {
      planSlug: "free",
      planName: "Agentic Commerce Free",
      status: sub.status,
      updatedAt: new Date().toISOString(),
      shopifySubscriptionId: sub.admin_graphql_api_id,
    };
    await setCachedMerchantPlan(shopDomain, freePlan);

    // Track churn event
    ServerAnalyticsEvents.trackChurn(
      shopDomain,
      sub.status.toLowerCase(),
      undefined, // days_as_customer - would need to calculate from install date
      undefined, // lifetime_value - would need to calculate
      planSlug
    );

    logger.info(
      { shop: shopDomain, previousPlan: planSlug, status: sub.status },
      "[BillingWebhook] Subscription ended, merchant downgraded to free"
    );
  }
}

// ─── Express Route Registration ──────────────────────────────────────────────

export function setupBillingWebhook(app: Express, webhookSecret?: string): void {
  // SECURITY: Require SHOPIFY_API_SECRET for webhook HMAC verification
  // In production, this MUST be set. In development, we allow a warning.
  let secret: string;
  if (webhookSecret) {
    secret = webhookSecret;
  } else {
    try {
      secret = getRequiredSecret("SHOPIFY_API_SECRET", undefined, undefined);
    } catch {
      if (isProduction()) {
        throw new Error(
          "[SECURITY] SHOPIFY_API_SECRET is required for webhook verification in production"
        );
      }
      logger.warn(
        "[BillingWebhook] SHOPIFY_API_SECRET not set - webhook verification disabled in development"
      );
      secret = "";
    }
  }

  app.post(
    "/webhooks/app-subscriptions-update",
    expressLib.raw({ type: "application/json" }),
    (req: Request, res: Response) => {
      // Verify HMAC
      const hmacHeader = req.headers["x-shopify-hmac-sha256"] as string;
      if (!hmacHeader || !secret) {
        logger.warn("[BillingWebhook] Missing HMAC header or webhook secret");
        res.status(401).json({ error: "Unauthorized" });
        return;
      }

      const rawBody = req.body as Buffer;
      if (!Buffer.isBuffer(rawBody)) {
        res.status(400).json({ error: "Invalid request body" });
        return;
      }

      if (!verifyWebhookHmac(rawBody, hmacHeader, secret)) {
        logger.warn("[BillingWebhook] Invalid HMAC signature");
        res.status(401).json({ error: "Invalid signature" });
        return;
      }

      // SECURITY: Only extract and trust header values AFTER full HMAC verification
      const shopDomain = req.headers["x-shopify-shop-domain"] as string;
      if (!shopDomain || !shopDomain.endsWith(".myshopify.com")) {
        logger.warn({ shopDomain }, "[BillingWebhook] Invalid or missing shop domain header");
        res.status(400).json({ error: "Invalid request" });
        return;
      }

      let payload: AppSubscriptionUpdatePayload;
      try {
        payload = JSON.parse(rawBody.toString("utf8"));
      } catch {
        logger.error("[BillingWebhook] Failed to parse webhook payload");
        res.status(400).json({ error: "Invalid payload" });
        return;
      }

      // Respond immediately (Shopify requires fast 200)
      res.status(200).send("OK");

      setImmediate(() => {
        processSubscriptionUpdate(shopDomain, payload).catch((error) => {
          logger.error({ error, shop: shopDomain }, "[BillingWebhook] Async processing failed");
        });
      });
    }
  );

  logger.info("[BillingWebhook] APP_SUBSCRIPTIONS_UPDATE webhook registered at /webhooks/app-subscriptions-update");
}

// ─── Notification Emitter (for in-app notifications) ─────────────────────────

export type BillingEventListener = (event: {
  shop: string;
  oldPlan: PlanSlug;
  newPlan: PlanSlug;
  status: string;
}) => void;

const billingEventListeners: BillingEventListener[] = [];

export function onBillingChange(listener: BillingEventListener): () => void {
  billingEventListeners.push(listener);
  return () => {
    const idx = billingEventListeners.indexOf(listener);
    if (idx >= 0) billingEventListeners.splice(idx, 1);
  };
}
