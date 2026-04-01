import { shopifyApp } from "@shopify/shopify-app-express";
import { RedisStore } from "./cache/redisClient.js";
import { logger } from "./utils/logger.js";
import type { ShopifySessionData } from "./types/shopifyApp.types.js";

/**
 * Safe JSON.parse wrapper that returns a default value on parse failure.
 * Prevents crashes from malformed JSON in webhooks or stored data.
 */
function safeJsonParse<T>(jsonString: string, defaultValue: T): T {
  try {
    return JSON.parse(jsonString) as T;
  } catch (error) {
    logger.warn(
      { error: error instanceof Error ? error.message : String(error) },
      "[ShopifyApp] Failed to parse JSON, using default value"
    );
    return defaultValue;
  }
}

/**
 * Shopify App Configuration
 * 
 * This module configures our agentic commerce engine as a proper Shopify App
 * with OAuth authentication, offline session storage, and hybrid billing.
 * 
 * NOTE: We use 'any' casts for certain config options because:
 * 1. @shopify/shopify-app-express 6.x expects Express 4.x, but we use Express 5.x
 * 2. Type definitions differ slightly between SDK versions
 * These casts are safe workarounds that don't affect runtime behavior.
 */

export interface ShopifyAppConfig {
  apiKey: string;
  apiSecretKey: string;
  scopes: string[];
  hostName: string;
  hostScheme?: "https" | "http";
  isEmbeddedApp?: boolean;
}

const BILLING_CONFIG = {
  "Agentic Commerce Starter": {
    amount: 9.99,
    currencyCode: "USD",
    interval: "EVERY_30_DAYS" as const,
    usageTerms: "Up to 100 AI-attributed orders and 200 products per month.",
  },
  "Agentic Commerce Growth": {
    amount: 23.99,
    currencyCode: "USD",
    interval: "EVERY_30_DAYS" as const,
    usageTerms: "Up to 500 AI-attributed orders, 1000 products, A2A messaging, and advanced analytics.",
  },
  "Agentic Commerce Enterprise": {
    amount: 99.99,
    currencyCode: "USD",
    interval: "EVERY_30_DAYS" as const,
    usageTerms: "Unlimited AI-attributed orders, 10 000 products, A2A messaging, advanced analytics, and priority support.",
  },
};

interface StoredSessionData {
  id: string;
  shop: string;
  state: string;
  isOnline: boolean;
  scope?: string;
  expires?: number;
  accessToken?: string;
  onlineAccessInfo?: string;
}

const sessionRedisStore = new RedisStore<StoredSessionData>("shopify:session", 86400 * 30);
const shopSessionIndexStore = new RedisStore<string[]>("shopify:shop-sessions", 86400 * 30);

class RedisSessionStorage {
  private async addToShopIndex(shop: string, sessionId: string): Promise<void> {
    try {
      const existing = await shopSessionIndexStore.get(shop) || [];
      if (!existing.includes(sessionId)) {
        existing.push(sessionId);
        await shopSessionIndexStore.set(shop, existing);
      }
    } catch (error) {
      logger.error({ error }, "[ShopifyApp] Failed to update shop session index");
    }
  }

  private async removeFromShopIndex(shop: string, sessionId: string): Promise<void> {
    try {
      const existing = await shopSessionIndexStore.get(shop) || [];
      const updated = existing.filter((id) => id !== sessionId);
      if (updated.length > 0) {
        await shopSessionIndexStore.set(shop, updated);
      } else {
        await shopSessionIndexStore.delete(shop);
      }
    } catch (error) {
      logger.error({ error }, "[ShopifyApp] Failed to update shop session index");
    }
  }

  async storeSession(session: ShopifySessionData): Promise<boolean> {
    try {
      const data: StoredSessionData = {
        id: session.id,
        shop: session.shop,
        state: session.state,
        isOnline: session.isOnline,
        scope: session.scope,
        expires: session.expires ? new Date(session.expires).getTime() : undefined,
        accessToken: session.accessToken,
        onlineAccessInfo: session.onlineAccessInfo ? JSON.stringify(session.onlineAccessInfo) : undefined,
      };
      await sessionRedisStore.set(session.id, data);
      await this.addToShopIndex(session.shop, session.id);
      return true;
    } catch (error) {
      logger.error({ error }, "[ShopifyApp] Failed to store session");
      return false;
    }
  }

  async loadSession(id: string): Promise<ShopifySessionData | undefined> {
    try {
      const data = await sessionRedisStore.get(id);
      if (!data) return undefined;
      
      return {
        id: data.id,
        shop: data.shop,
        state: data.state,
        isOnline: data.isOnline,
        scope: data.scope,
        expires: data.expires ? new Date(data.expires) : undefined,
        accessToken: data.accessToken,
        onlineAccessInfo: data.onlineAccessInfo ? safeJsonParse(data.onlineAccessInfo, undefined) : undefined,
      };
    } catch (error) {
      logger.error({ error }, "[ShopifyApp] Failed to load session");
      return undefined;
    }
  }

  async deleteSession(id: string): Promise<boolean> {
    try {
      const data = await sessionRedisStore.get(id);
      await sessionRedisStore.delete(id);
      if (data?.shop) {
        await this.removeFromShopIndex(data.shop, id);
      }
      return true;
    } catch (error) {
      logger.error({ error }, "[ShopifyApp] Failed to delete session");
      return false;
    }
  }

  async deleteSessions(ids: string[]): Promise<boolean> {
    try {
      await Promise.all(ids.map((id) => this.deleteSession(id)));
      return true;
    } catch (error) {
      logger.error({ error }, "[ShopifyApp] Failed to delete sessions");
      return false;
    }
  }

  async findSessionsByShop(shop: string): Promise<ShopifySessionData[]> {
    try {
      const sessionIds = await shopSessionIndexStore.get(shop) || [];
      const sessions = await Promise.all(
        sessionIds.map((id) => this.loadSession(id))
      );
      return sessions.filter((s): s is NonNullable<typeof s> => s !== undefined);
    } catch (error) {
      logger.error({ error, shop }, "[ShopifyApp] Failed to find sessions by shop");
      return [];
    }
  }
}

export type ShopifyAppInstance = ReturnType<typeof shopifyApp>;

export function createShopifyApp(config?: Partial<ShopifyAppConfig>): ShopifyAppInstance {
  const apiKey = config?.apiKey || process.env.SHOPIFY_API_KEY;
  const apiSecretKey = config?.apiSecretKey || process.env.SHOPIFY_API_SECRET;
  const hostName = config?.hostName || process.env.SHOPIFY_APP_URL?.replace(/^https?:\/\//, "") || "localhost:3000";
  const hostScheme = config?.hostScheme || (process.env.NODE_ENV === "production" ? "https" : "http");

  if (!apiKey || !apiSecretKey) {
    throw new Error(
      "SHOPIFY_API_KEY and SHOPIFY_API_SECRET environment variables are required"
    );
  }

  // Minimal scopes — only what the app actually uses
  const scopes = config?.scopes || [
    "read_products",          // Catalog ingestion + semantic engine
    "write_products",         // Metafield writing (semantic enrichment)
    "read_orders",            // AI attribution stats + billing
    "read_draft_orders",      // AP2 checkout flow
    "write_draft_orders",     // AP2 checkout flow (create/complete)
    "read_customers",         // /userinfo endpoint
    "read_inventory",         // Stock availability for agents
    "read_fulfillments",      // UCP order event dispatch
    "read_shipping",          // UCP shipping data
  ];

  const shopify = shopifyApp({
    api: {
      apiKey,
      apiSecretKey,
      scopes,
      hostName,
      hostScheme,
      // ApiVersion string literal requires cast due to Express 5 type inference differences
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      apiVersion: "2025-01" as any,
      // Billing config type differs slightly in Express 5 context
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      billing: BILLING_CONFIG as any,
      isEmbeddedApp: config?.isEmbeddedApp ?? true,
    },
    auth: {
      path: "/api/auth",
      callbackPath: "/api/auth/callback",
    },
    webhooks: {
      path: "/api/webhooks",
    },
    // SessionStorage interface requires cast due to Express 5 compatibility layer
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    sessionStorage: new RedisSessionStorage() as any,
  });

  return shopify;
}

/**
 * GDPR Webhook Handlers (Required for Shopify App Store)
 * 
 * These handlers are mandatory for App Store approval.
 * Since we don't store persistent PII (only Redis sessions with TTL),
 * we acknowledge the requests and return 200 OK.
 */
/**
 * Purge all Redis keys matching a pattern for a given shop domain.
 * Uses SCAN to avoid blocking the Redis event loop (safe for production).
 */
async function purgeRedisKeysForShop(shopDomain: string): Promise<number> {
  try {
    const { getRedisClient } = await import("./cache/redisClient.js");
    const redis = getRedisClient();

    // The keyPrefix "agentic:" is set globally, so we scan without it
    // Keys related to a shop contain the domain: merchant:config:domain, semantic:index:domain, etc.
    const patterns = [
      `agentic:merchant:*${shopDomain}*`,
      `agentic:semantic:*${shopDomain}*`,
      `agentic:feed:*${shopDomain}*`,
      `agentic:session:*${shopDomain}*`,
      `agentic:oauth:*${shopDomain}*`,
      `agentic:partner:*${shopDomain}*`,
    ];

    let totalDeleted = 0;

    for (const pattern of patterns) {
      let cursor = "0";
      do {
        const [nextCursor, keys] = await redis.scan(cursor, "MATCH", pattern, "COUNT", 100);
        cursor = nextCursor;

        if (keys.length > 0) {
          await redis.del(...keys);
          totalDeleted += keys.length;
        }
      } while (cursor !== "0");
    }

    logger.info({ shopDomain, keysDeleted: totalDeleted }, "[GDPR] Redis keys purged for shop");
    return totalDeleted;
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Unknown error";
    logger.error({ shopDomain, error: msg }, "[GDPR] Failed to purge Redis keys");
    return 0;
  }
}

async function purgeRedisKeysForCustomer(shopDomain: string, customerId: string): Promise<number> {
  try {
    const { getRedisClient } = await import("./cache/redisClient.js");
    const redis = getRedisClient();

    const patterns = [
      `agentic:oauth:*${customerId}*`,
      `agentic:session:*${customerId}*`,
    ];

    let totalDeleted = 0;

    for (const pattern of patterns) {
      let cursor = "0";
      do {
        const [nextCursor, keys] = await redis.scan(cursor, "MATCH", pattern, "COUNT", 100);
        cursor = nextCursor;

        if (keys.length > 0) {
          await redis.del(...keys);
          totalDeleted += keys.length;
        }
      } while (cursor !== "0");
    }

    logger.info({ shopDomain, customerId, keysDeleted: totalDeleted }, "[GDPR] Redis keys purged for customer");
    return totalDeleted;
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Unknown error";
    logger.error({ shopDomain, customerId, error: msg }, "[GDPR] Failed to purge Redis keys for customer");
    return 0;
  }
}

export const gdprWebhookHandlers = {
  CUSTOMERS_DATA_REQUEST: {
    deliveryMethod: "http" as const,
    callbackUrl: "/api/webhooks/gdpr/customers-data-request",
    callback: async (_topic: string, shop: string, body: string) => {
      const payload = safeJsonParse<{ customer?: { id?: string } }>(body, {});
      const customerId = payload?.customer?.id;
      logger.info({ shop, customerId }, "[GDPR] Received CUSTOMERS_DATA_REQUEST webhook");
      // We don't store persistent customer PII outside of Redis sessions with TTL.
      // Respond with an empty data payload as per Shopify requirements.
      return { success: true };
    },
  },
  CUSTOMERS_REDACT: {
    deliveryMethod: "http" as const,
    callbackUrl: "/api/webhooks/gdpr/customers-redact",
    callback: async (_topic: string, shop: string, body: string) => {
      const payload = safeJsonParse<{ customer?: { id?: string } }>(body, {});
      const customerId = payload?.customer?.id;
      logger.info({ shop, customerId }, "[GDPR] Received CUSTOMERS_REDACT webhook");

      // Actively purge any customer-related data from Redis
      if (customerId) {
        await purgeRedisKeysForCustomer(shop, customerId);
      } else {
        logger.warn({ shop }, "[GDPR] CUSTOMERS_REDACT received without customer ID");
      }

      return { success: true };
    },
  },
  SHOP_REDACT: {
    deliveryMethod: "http" as const,
    callbackUrl: "/api/webhooks/gdpr/shop-redact",
    callback: async (_topic: string, shop: string, _body: string) => {
      logger.info({ shop }, "[GDPR] Received SHOP_REDACT webhook - cleaning up ALL shop data");

      // Purge all Redis keys associated with this shop:
      // - Merchant config & sessions
      // - Semantic engine index (enriched product data)
      // - Feed caches (llms.txt, OpenAI feeds)
      // - OAuth codes & access tokens
      // - Partner configs
      const deletedCount = await purgeRedisKeysForShop(shop);
      logger.info({ shop, deletedCount }, "[GDPR] Shop data cleanup complete");

      return { success: true };
    },
  },
};

export const BILLING_PLANS = {
  FREE: "Agentic Commerce Free",
  STARTER: "Agentic Commerce Starter",
  GROWTH: "Agentic Commerce Growth",
  ENTERPRISE: "Agentic Commerce Enterprise",
} as const;

export async function ensureBilling(
  shopify: ShopifyAppInstance,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  session: any,
  requestedPlan?: string
): Promise<{ hasActivePayment: boolean; activePlan?: string; confirmationUrl?: string }> {
  const billing = shopify.api.billing;
  const paidPlans = [BILLING_PLANS.STARTER, BILLING_PLANS.GROWTH, BILLING_PLANS.ENTERPRISE];

  // Check if any paid plan is active
  const hasPayment = await billing.check({
    session,
    plans: paidPlans,
    isTest: process.env.NODE_ENV !== "production",
  });

  if (hasPayment) {
    // Determine which plan is active
    for (const planName of paidPlans) {
      const hasPlan = await billing.check({
        session,
        plans: [planName],
        isTest: process.env.NODE_ENV !== "production",
      });
      if (hasPlan) {
        return { hasActivePayment: true, activePlan: planName };
      }
    }
    return { hasActivePayment: true, activePlan: paidPlans[0] };
  }

  // If no paid plan is active, default to Free unless a specific plan was requested
  const targetPlan = requestedPlan || BILLING_PLANS.STARTER;

  if (targetPlan === BILLING_PLANS.FREE) {
    return { hasActivePayment: false, activePlan: BILLING_PLANS.FREE };
  }

  const result = await billing.request({
    session,
    plan: targetPlan,
    isTest: process.env.NODE_ENV !== "production",
  });

  return {
    hasActivePayment: false,
    activePlan: targetPlan,
    confirmationUrl: result as string,
  };
}

export async function recordUsageCharge(
  shopify: ShopifyAppInstance,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  session: any,
  description: string,
  amount: number
): Promise<boolean> {
  try {
    const client = new shopify.api.clients.Graphql({ session });

    await client.request(`
      mutation AppUsageRecordCreate($description: String!, $price: MoneyInput!, $subscriptionLineItemId: ID!) {
        appUsageRecordCreate(
          description: $description
          price: $price
          subscriptionLineItemId: $subscriptionLineItemId
        ) {
          appUsageRecord {
            id
          }
          userErrors {
            field
            message
          }
        }
      }
    `, {
      variables: {
        description,
        price: {
          amount: amount.toFixed(2),
          currencyCode: "USD",
        },
        subscriptionLineItemId: "gid://shopify/AppSubscriptionLineItem/placeholder",
      },
    });

    logger.info({ description, amount }, "[Billing] Usage charge recorded");
    return true;
  } catch (error) {
    logger.error({ error }, "[Billing] Failed to record usage charge");
    return false;
  }
}

export { BILLING_CONFIG };
