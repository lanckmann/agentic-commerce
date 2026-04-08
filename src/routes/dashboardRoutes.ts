/**
 * Dashboard Routes Module
 * Handles merchant dashboard API endpoints (notifications, analytics, loyalty, templates, etc.)
 */

import { Express, Request, Response } from "express";
import express from "express";

import { requireMerchantAuth, requireAdminAuth } from "../middleware/merchantAuth.js";
import { getMerchantShop } from "../types/express.types.js";
import rateLimit from "express-rate-limit";
import { validate } from "../schemas/api.schemas.js";
import {
  NotificationQuerySchema,
  MarkReadSchema,
  AnalyticsFunnelQuerySchema,
  A2AInboxQuerySchema,
  CreateApiKeySchema,
  KeyIdParamSchema,
  CreateExportSchema,
  ExportIdParamSchema,
} from "../schemas/api.schemas.js";
import {
  getNotifications,
  markAsRead,
  markAllAsRead,
  getUnreadCount,
} from "../services/notificationService.js";
import { getFunnelSummary, getLifecycleAggregation, getMerchantLifecycle } from "../services/analyticsService.js";
import { getA2AInbox, getA2AInboxStats } from "../services/a2aInboxService.js";
import type { ApiScope } from "../services/developerApiService.js";
import {
  createApiKey,
  getApiKey,
  revokeApiKey,
  getDeveloperPortalStats,
  validateApiKey,
  hasScope,
  trackApiUsage,
} from "../services/developerApiService.js";
import {
  getExportStats,
  createExport,
  listExports,
  getExport,
} from "../services/exportService.js";
import { getShopifyClientForMerchant } from "../services/merchantRegistry.js";
import { logger } from "../utils/logger.js";
import { recordDashboardLatency } from "../services/sloService.js";

// ─── Setup Dashboard Routes ──────────────────────────────────────────────

// Rate limiter for write endpoints (exports, notifications, keys)
const writeRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: { error: "Too many requests, please try again later" },
  standardHeaders: true,
  legacyHeaders: false,
});

export function setupDashboardRoutes(app: Express): void {
  // SLI 4 — Track dashboard API latency for all /api/ routes in this module
  app.use("/api", (req: Request, res: Response, next) => {
    const start = Date.now();
    res.on("finish", () => {
      recordDashboardLatency(Date.now() - start);
    });
    next();
  });
  // ─── Notification API ──────────────────────────────────────────────────

  app.get("/api/notifications", requireMerchantAuth, validate({ query: NotificationQuerySchema }), async (req: Request, res: Response) => {
    try {
      const shop = getMerchantShop(res)!;
      const limit = Math.max(1, Math.min(parseInt(req.query.limit as string) || 20, 250));
      const unreadOnly = req.query.unread_only === "true";

      const notifications = await getNotifications(shop, { limit, unreadOnly });
      const unreadCount = await getUnreadCount(shop);

      res.json({ notifications, unreadCount, shop });
    } catch (_error) {
      res.status(500).json({ error: "Failed to fetch notifications" });
    }
  });

  app.post("/api/notifications/mark-read", requireMerchantAuth, writeRateLimiter, express.json({ limit: "100kb" }), validate({ body: MarkReadSchema }), async (req: Request, res: Response) => {
    try {
      const shop = getMerchantShop(res)!;
      const ids: string[] = req.body.notification_ids;

      const marked = await markAsRead(shop, ids);
      res.json({ marked });
    } catch (_error) {
      res.status(500).json({ error: "Failed to mark notifications" });
    }
  });

  app.post("/api/notifications/mark-all-read", requireMerchantAuth, writeRateLimiter, async (req: Request, res: Response) => {
    try {
      const shop = getMerchantShop(res)!;
      const marked = await markAllAsRead(shop);
      res.json({ marked });
    } catch (_error) {
      res.status(500).json({ error: "Failed to mark all notifications" });
    }
  });

  // ─── Analytics Funnel API ──────────────────────────────────────────────

  app.get("/api/analytics/funnel", requireMerchantAuth, validate({ query: AnalyticsFunnelQuerySchema }), async (req: Request, res: Response) => {
    try {
      const shop = getMerchantShop(res)!;
      const days = Math.max(1, Math.min(parseInt(req.query.days as string) || 30, 365));

      const summary = await getFunnelSummary(shop, days);
      res.json(summary);
    } catch (error) {
      logger.error({ error }, "[Analytics] Failed to fetch funnel data");
      res.status(500).json({ error: "Failed to fetch analytics data" });
    }
  });

  // ─── A2A Inbox API ──────────────────────────────────────────────────

  app.get("/api/a2a/inbox", requireMerchantAuth, validate({ query: A2AInboxQuerySchema }), async (req: Request, res: Response) => {
    try {
      const shop = getMerchantShop(res)!;
      const limit = Math.max(1, Math.min(parseInt(req.query.limit as string) || 50, 250));
      const intent = req.query.intent as string | undefined;
      const agentId = req.query.agent_id as string | undefined;

      const messages = await getA2AInbox(shop, { limit, intent, senderAgentId: agentId });
      res.json({ messages, shop, count: messages.length });
    } catch (error) {
      logger.error({ error }, "[A2A] Failed to fetch inbox");
      res.status(500).json({ error: "Failed to fetch A2A inbox" });
    }
  });

  app.get("/api/a2a/stats", requireMerchantAuth, async (req: Request, res: Response) => {
    try {
      const shop = getMerchantShop(res)!;

      const stats = await getA2AInboxStats(shop);
      res.json(stats);
    } catch (error) {
      logger.error({ error }, "[A2A] Failed to fetch inbox stats");
      res.status(500).json({ error: "Failed to fetch A2A stats" });
    }
  });

  // ─── Developer API (Public Key Management) ────────────────────────────

  app.post("/api/developer/keys", requireMerchantAuth, writeRateLimiter, express.json({ limit: "100kb" }), validate({ body: CreateApiKeySchema }), async (req: Request, res: Response) => {
    try {
      const shop = getMerchantShop(res)!;
      const { name, scopes } = req.body;
      const result = await createApiKey(
        shop,
        name,
        "",
        (scopes || ["catalog:read"]) as ApiScope[],
        {}
      );
      res.status(201).json({
        key: result.key,
        rawKey: result.rawKey,
        warning: "Save this key now — it won't be shown again.",
      });
    } catch (_error) {
      res.status(500).json({ error: "Failed to create API key" });
    }
  });

  app.get("/api/developer/keys", requireMerchantAuth, async (req: Request, res: Response) => {
    try {
      const shop = getMerchantShop(res)!;
      const stats = await getDeveloperPortalStats(shop);
      res.json(stats);
    } catch (_error) {
      res.status(500).json({ error: "Failed to fetch API keys" });
    }
  });

  app.get("/api/developer/keys/:keyId", requireMerchantAuth, validate({ params: KeyIdParamSchema }), async (req: Request, res: Response) => {
    try {
      const shop = getMerchantShop(res)!;
      const key = await getApiKey(shop, req.params.keyId as string);
      if (!key) { res.status(404).json({ error: "API key not found" }); return; }
      res.json(key);
    } catch (_error) {
      res.status(500).json({ error: "Failed to fetch API key" });
    }
  });

  app.delete("/api/developer/keys/:keyId", requireMerchantAuth, validate({ params: KeyIdParamSchema }), async (req: Request, res: Response) => {
    try {
      const shop = getMerchantShop(res)!;
      const revoked = await revokeApiKey(shop, req.params.keyId as string);
      if (!revoked) { res.status(404).json({ error: "API key not found" }); return; }
      res.json({ revoked: true });
    } catch (_error) {
      res.status(500).json({ error: "Failed to revoke API key" });
    }
  });

  // Developer API — public endpoint (authenticated by developer API key)
  app.get("/api/v1/catalog", async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      const rawKey = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : undefined;
      if (!rawKey) {
        res.status(401).json({ error: "API key required (Bearer token)" });
        return;
      }

      const validation = await validateApiKey(rawKey);
      if (!validation.valid || !validation.key) {
        res.status(401).json({ error: validation.error || "Invalid API key" });
        return;
      }

      if (!hasScope(validation.key, "catalog:read")) {
        res.status(403).json({ error: "Missing scope: catalog:read" });
        return;
      }

      await trackApiUsage(validation.key.merchantDomain, validation.key.id, "catalog:read");

      const merchantClient = await getShopifyClientForMerchant(validation.key.merchantDomain);
      if (!merchantClient) {
        res.status(503).json({ error: "Merchant store not configured" });
        return;
      }

      const maxProducts = Math.min(parseInt(req.query.limit as string) || 50, 250);
      const products = await merchantClient.fetchProducts({ maxProducts });

      res.json({
        products: products.map((p) => {
          const prod = p as unknown as Record<string, unknown>;
          return {
            id: prod.id,
            title: prod.title,
            description: prod.description,
            handle: prod.handle,
            vendor: prod.vendor,
            productType: prod.productType,
            tags: prod.tags,
            variants: Array.isArray(prod.variants) ? (prod.variants as Array<Record<string, unknown>>).map((v) => ({
              id: v.id,
              title: v.title,
              price: v.price,
              sku: v.sku,
              available: v.availableForSale ?? true,
            })) : [],
            images: Array.isArray(prod.images) ? (prod.images as Array<Record<string, unknown>>).map((img) => ({
              url: img.url,
              altText: img.altText,
            })) : [],
          };
        }),
        total: products.length,
      });
    } catch (_error) {
      res.status(500).json({ error: "Failed to fetch catalog" });
    }
  });

  // ─── Export API ─────────────────────────────────────────────────────────

  app.get("/api/exports/stats", requireMerchantAuth, async (req: Request, res: Response) => {
    try {
      const shop = getMerchantShop(res)!;
      const stats = await getExportStats(shop);
      res.json(stats);
    } catch (_error) {
      res.status(500).json({ error: "Failed to get export stats" });
    }
  });

  app.post("/api/exports", requireMerchantAuth, writeRateLimiter, express.json({ limit: "100kb" }), validate({ body: CreateExportSchema }), async (req: Request, res: Response) => {
    try {
      const shop = getMerchantShop(res)!;
      const { type, format, filters } = req.body;

      const exp = await createExport(type, format, shop, filters);
      res.status(201).json(exp);
    } catch (_error) {
      res.status(500).json({ error: "Failed to create export" });
    }
  });

  app.get("/api/exports", requireMerchantAuth, async (req: Request, res: Response) => {
    try {
      const shop = getMerchantShop(res)!;
      const exports = await listExports(shop);
      res.json({ exports, count: exports.length });
    } catch (_error) {
      res.status(500).json({ error: "Failed to list exports" });
    }
  });

  app.get("/api/exports/:exportId", requireMerchantAuth, validate({ params: ExportIdParamSchema }), async (req: Request, res: Response) => {
    try {
      const shop = getMerchantShop(res)!;
      const exportId = req.params.exportId as string;
      const exp = await getExport(exportId);
      if (!exp) { res.status(404).json({ error: "Export not found" }); return; }
      if (exp.merchantDomain !== shop) { res.status(403).json({ error: "Access denied" }); return; }
      res.json(exp);
    } catch (_error) {
      res.status(500).json({ error: "Failed to get export" });
    }
  });

  app.get("/api/exports/:exportId/download", requireMerchantAuth, validate({ params: ExportIdParamSchema }), async (req: Request, res: Response) => {
    try {
      const shop = getMerchantShop(res)!;
      const exportId = req.params.exportId as string;
      const exp = await getExport(exportId);
      if (!exp || !exp.data) { res.status(404).json({ error: "Export not found or not ready" }); return; }
      if (exp.merchantDomain !== shop) { res.status(403).json({ error: "Access denied" }); return; }

      const contentType = exp.format === "csv" ? "text/csv" : "application/json";
      const extension = exp.format === "csv" ? "csv" : "json";
      const filename = `${exp.type}_${exp.merchantDomain}_${Date.now()}.${extension}`;

      res.setHeader("Content-Type", contentType);
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      res.send(exp.data);
    } catch (_error) {
      res.status(500).json({ error: "Failed to download export" });
    }
  });

  // ─── Lifecycle / Time-to-Value Analytics API ─────────────────────────────

  /**
   * GET /api/admin/analytics/lifecycle
   * Returns aggregated merchant lifecycle metrics (median TTV, cohort activation).
   */
  app.get("/api/admin/analytics/lifecycle", requireAdminAuth, async (_req: Request, res: Response) => {
    try {
      const aggregation = await getLifecycleAggregation();
      res.json(aggregation);
    } catch (error) {
      logger.error({ error }, "[Lifecycle] Failed to fetch lifecycle aggregation");
      res.status(500).json({ error: "Failed to fetch lifecycle analytics" });
    }
  });

  /**
   * GET /api/admin/analytics/lifecycle/:merchantDomain
   * Returns lifecycle data for a single merchant.
   */
  app.get("/api/admin/analytics/lifecycle/:merchantDomain", requireAdminAuth, async (req: Request, res: Response) => {
    try {
      const merchantDomain = req.params.merchantDomain as string;
      if (!merchantDomain || !merchantDomain.endsWith(".myshopify.com")) {
        res.status(400).json({ error: "Invalid merchant domain" });
        return;
      }

      const lifecycle = await getMerchantLifecycle(merchantDomain);
      if (!lifecycle) {
        res.status(404).json({ error: "Merchant lifecycle data not found" });
        return;
      }

      res.json(lifecycle);
    } catch (error) {
      logger.error({ error }, "[Lifecycle] Failed to fetch merchant lifecycle");
      res.status(500).json({ error: "Failed to fetch merchant lifecycle data" });
    }
  });
}
