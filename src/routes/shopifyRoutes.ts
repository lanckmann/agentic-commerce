/**
 * Shopify Routes Module
 * Single Responsibility: Shopify App OAuth, dashboard stats, and features endpoints
 */

import { Express, Request, Response } from "express";
import express from "express";
import { logger } from "../utils/logger.js";
import { getShopifyClientForMerchant } from "../services/merchantRegistry.js";
import { getFeatureFlags, isFeatureEnabled } from "../lib/featureFlags.js";
import { createShopifyApp, ensureBilling, gdprWebhookHandlers } from "../shopifyApp.js";
import { createSemanticEngine } from "../semanticEngine.js";
import { triggerCatalogAuditAsync } from "../services/catalogAuditor.js";
import { sendWelcomeEmail } from "../services/emailService.js";
import { sanitizeErrorDetails } from "../mcp/ucpMappers.js";
import { getRedisClient } from "../cache/redisClient.js";
import { ServerAnalyticsEvents } from "../lib/analytics.js";

export function setupShopifyAppRoutes(app: Express): ReturnType<typeof createShopifyApp> | null {
  let shopifyApp: ReturnType<typeof createShopifyApp> | null = null;

  try {
    if (process.env.SHOPIFY_API_KEY && process.env.SHOPIFY_API_SECRET) {
      shopifyApp = createShopifyApp();

      app.get("/api/auth", shopifyApp.auth.begin());
      app.get("/api/auth/callback", shopifyApp.auth.callback(), async (req: Request, res: Response) => {
        const session = res.locals.shopify?.session;

        if (!session) {
          res.status(401).json({ error: "Authentication failed" });
          return;
        }

        // Detect reinstallation: check for uninstall marker
        try {
          const redis = getRedisClient();
          const uninstallMarker = await redis.get(`agentic:uninstalled:${session.shop}`);
          if (uninstallMarker) {
            logger.info({ shop: session.shop }, "[ShopifyApp] Reinstallation detected — cleaning residual data");

            // Remove the uninstall marker
            await redis.del(`agentic:uninstalled:${session.shop}`);

            // Clean any residual plan cache to ensure fresh start at free
            await redis.del(`merchant:plan:${session.shop}`);

            // Track reinstallation
            ServerAnalyticsEvents.appInstalled(session.shop, "reinstall");
          }
        } catch (reinstallErr) {
          logger.warn({ error: reinstallErr, shop: session.shop }, "[ShopifyApp] Reinstallation check failed (non-blocking)");
        }

        const billingResult = await ensureBilling(shopifyApp!, session);

        if (!billingResult.hasActivePayment && billingResult.confirmationUrl) {
          res.redirect(billingResult.confirmationUrl);
          return;
        }

        try {
          const merchantClient = await getShopifyClientForMerchant(session.shop);
          if (merchantClient && process.env.ANTHROPIC_API_KEY && isFeatureEnabled("semantic_engine")) {
            const semanticEngine = createSemanticEngine();
            triggerCatalogAuditAsync(merchantClient, semanticEngine, session.shop);
          } else {
            logger.warn(
              { shop: session.shop },
              "[ShopifyApp] Skipping post-onboarding catalog audit — missing ShopifyClient or ANTHROPIC_API_KEY"
            );
          }
        } catch (auditError) {
          logger.error({ error: auditError, shop: session.shop }, "[ShopifyApp] Failed to trigger catalog audit");
        }

        try {
          const shopName = session.shop.replace(".myshopify.com", "");
          const merchantEmail = process.env.MERCHANT_EMAIL || `${shopName}@merchant.shopify.com`;
          sendWelcomeEmail(session.shop, merchantEmail, shopName).catch((err) => {
            logger.warn({ error: String(err), shop: session.shop }, "[Email] Failed to send welcome email");
          });
        } catch (emailErr) {
          logger.warn({ error: String(emailErr) }, "[Email] Welcome email setup error");
        }

        const hostParam = typeof req.query.host === "string" && /^[a-zA-Z0-9+/=_-]+$/.test(req.query.host)
          ? req.query.host
          : "";
        res.redirect(`/?shop=${encodeURIComponent(session.shop)}&host=${encodeURIComponent(hostParam)}`);
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      app.post("/api/webhooks", shopifyApp.processWebhooks({ webhookHandlers: gdprWebhookHandlers as any }));

      logger.info("[ShopifyApp] OAuth and billing routes registered");
    } else {
      logger.warn("[ShopifyApp] SHOPIFY_API_KEY/SECRET not set - Shopify App routes disabled");
    }
  } catch (error) {
    logger.error({ error }, "[ShopifyApp] Failed to initialize");
  }

  return shopifyApp;
}

export function setupDashboardStatsRoute(
  app: Express,
  shopifyApp: ReturnType<typeof createShopifyApp> | null
): void {
  if (!shopifyApp) {
    app.get("/api/dashboard/stats", (_req: Request, res: Response) => {
      res.status(503).json({ error: "Shopify App not configured - set SHOPIFY_API_KEY and SHOPIFY_API_SECRET" });
    });
  } else {
    app.get(
      "/api/dashboard/stats",
      shopifyApp.validateAuthenticatedSession(),
      express.json({ limit: "1mb" }),
      async (req: Request, res: Response) => {
        const session = res.locals.shopify.session;
        const shop = session.shop;

        if (!shop) {
          res.status(401).json({ error: "Unauthorized - valid Shopify session required" });
          return;
        }

        try {
          const merchantClient = await getShopifyClientForMerchant(shop);
          if (!merchantClient) {
            res.status(503).json({ error: "ShopifyClient not available for this merchant — ensure credentials are registered" });
            return;
          }

          const recentOrders = await merchantClient.getRecentOrders(100);

          const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
          const monthlyOrders = recentOrders.filter(
            (order: { createdAt: string }) => new Date(order.createdAt).getTime() >= thirtyDaysAgo
          );

          const aiAttributedOrders = monthlyOrders.filter((order: { customAttributes: Array<{ key: string; value: string }> }) =>
            order.customAttributes.some(
              (attr: { key: string; value: string }) => attr.key === "ai_attribution_source" && attr.value === "ai_agent"
            )
          );

          const aiAttributedRevenue = aiAttributedOrders.reduce(
            (sum: number, order: { totalPriceSet: { shopMoney: { amount: string } } }) =>
              sum + parseFloat(order.totalPriceSet.shopMoney.amount),
            0
          );

          const { PLANS, getPlanByName } = await import("../billing/hybridBillingService.js");
          let activePlanSlug: string = "free";

          try {
            const subscription = await merchantClient.getActiveSubscription();
            if (subscription) {
              const matchedPlan = getPlanByName(subscription.name);
              if (matchedPlan) {
                activePlanSlug = matchedPlan.slug;
              } else {
                const subPrice = parseFloat(subscription.lineItems?.[0]?.plan?.pricingDetails?.price?.amount || "0");
                const priceMatch = Object.values(PLANS).find((p) => Math.abs(p.amount - subPrice) < 0.01);
                if (priceMatch) {
                  activePlanSlug = priceMatch.slug;
                }
              }
            }
          } catch (err) {
            logger.warn({ error: String(err) }, "[Dashboard] Failed to read active subscription, defaulting to free");
          }

          const activePlan = PLANS[activePlanSlug as keyof typeof PLANS] || PLANS.free;
          const subscriptionFee = activePlan.amount;
          const maxAiOrders = activePlan.maxAiOrders;
          const limitReached = maxAiOrders !== null && aiAttributedOrders.length >= maxAiOrders;

          const stats = {
            period: {
              start: new Date(thirtyDaysAgo).toISOString(),
              end: new Date().toISOString(),
            },
            plan: {
              slug: activePlan.slug,
              name: activePlan.name,
              amount: subscriptionFee,
              currency: activePlan.currencyCode,
              maxAiOrders: activePlan.maxAiOrders,
              maxProducts: activePlan.maxProducts,
            },
            usage: {
              ai_attributed_orders: aiAttributedOrders.length,
              ai_attributed_revenue: Math.round(aiAttributedRevenue * 100) / 100,
              order_limit: maxAiOrders,
              limit_reached: limitReached,
            },
            roi: {
              incremental_revenue: Math.round(aiAttributedRevenue * 100) / 100,
              subscription_cost: subscriptionFee,
              roi_percentage:
                subscriptionFee > 0 && aiAttributedRevenue > 0
                  ? Math.round(((aiAttributedRevenue / subscriptionFee) - 1) * 10000) / 100
                  : 0,
            },
          };

          const planSlugTyped = activePlanSlug as import("../billing/hybridBillingService.js").PlanSlug;
          const features = getFeatureFlags(planSlugTyped);

          res.json({ ...stats, features });
        } catch (error) {
          const errorMessage = error instanceof Error ? error.message : "Unknown error";
          res.status(500).json({ error: "Failed to fetch dashboard stats", details: sanitizeErrorDetails(errorMessage) });
        }
      }
    );
  }
}

export function setupFeaturesRoute(app: Express): void {
  app.get("/api/features", async (req: Request, res: Response) => {
    try {
      let planSlug: import("../billing/hybridBillingService.js").PlanSlug = "free";
      const shop = (res.locals as { merchantShop?: string }).merchantShop;

      if (shop) {
        try {
          const merchantClient = await getShopifyClientForMerchant(shop);
          if (merchantClient) {
            const { getPlanByName } = await import("../billing/hybridBillingService.js");
            const sub = await merchantClient.getActiveSubscription();
            if (sub) {
              const matched = getPlanByName(sub.name);
              if (matched) planSlug = matched.slug;
            }
          }
        } catch {
          // Default to free if can't determine plan
        }
      }

      const features = getFeatureFlags(planSlug);
      res.json({ plan: planSlug, features });
    } catch (_error) {
      res.status(500).json({ error: "Failed to fetch feature flags" });
    }
  });
}
