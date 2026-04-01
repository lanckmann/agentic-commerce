import { Express, Request, Response, NextFunction } from "express";
import expressLib from "express";
import crypto from "crypto";
import { logger } from "../utils/logger.js";
import { ServerAnalyticsEvents } from "../lib/analytics.js";

export interface WebhookPayload {
  topic: string;
  shop: string;
  [key: string]: unknown;
}

export interface InventoryUpdatePayload extends WebhookPayload {
  topic: "inventory_levels/update";
  inventory_item_id: number;
  location_id: number;
  available: number;
  updated_at: string;
}

export interface ProductUpdatePayload extends WebhookPayload {
  topic: "products/update" | "products/delete";
  id: number;
  title: string;
  handle: string;
  variants: Array<{
    id: number;
    inventory_quantity: number;
    barcode: string | null;
  }>;
}

export interface OrderCreatePayload extends WebhookPayload {
  topic: "orders/create";
  id: number;
  order_number: number;
  total_price: string;
  line_items: Array<{
    variant_id: number;
    quantity: number;
  }>;
}

export type ShopifyWebhookPayload =
  | InventoryUpdatePayload
  | ProductUpdatePayload
  | OrderCreatePayload
  | WebhookPayload;

export interface CacheInvalidator {
  invalidateProduct(productId: string): Promise<void>;
  invalidateInventory(variantId: string): Promise<void>;
  invalidateAll(): Promise<void>;
}

function verifyShopifyHmac(
  rawBody: Buffer,
  hmacHeader: string,
  webhookSecret: string
): boolean {
  const computedHmac = crypto
    .createHmac("sha256", webhookSecret)
    .update(rawBody)
    .digest("base64");

  try {
    return crypto.timingSafeEqual(
      Buffer.from(hmacHeader),
      Buffer.from(computedHmac)
    );
  } catch {
    return false;
  }
}

function createHmacVerificationMiddleware(webhookSecret: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const hmacHeader = req.headers["x-shopify-hmac-sha256"] as string;

    if (!hmacHeader) {
      res.status(401).json({ error: "Missing HMAC signature" });
      return;
    }

    const rawBody = req.body as Buffer;

    if (!Buffer.isBuffer(rawBody)) {
      res.status(400).json({ error: "Invalid request body format" });
      return;
    }

    const isValid = verifyShopifyHmac(rawBody, hmacHeader, webhookSecret);

    if (!isValid) {
      res.status(401).json({ error: "Invalid HMAC signature" });
      return;
    }

    try {
      (req as Request & { parsedBody: ShopifyWebhookPayload }).parsedBody =
        JSON.parse(rawBody.toString("utf8"));
    } catch {
      res.status(400).json({ error: "Invalid JSON payload" });
      return;
    }

    next();
  };
}

async function processWebhookAsync(
  topic: string,
  payload: ShopifyWebhookPayload,
  cacheInvalidator?: CacheInvalidator
): Promise<void> {
  const startTime = Date.now();
  logger.info({ topic, shop: payload.shop }, "[Webhook] Processing");

  // Track webhook received
  ServerAnalyticsEvents.webhookReceived(payload.shop, topic);

  if (!cacheInvalidator) {
    logger.warn("[Webhook] No cache invalidator configured, skipping cache update");
    return;
  }

  try {
    switch (topic) {
      case "inventory_levels/update": {
        const inventoryPayload = payload as InventoryUpdatePayload;
        await cacheInvalidator.invalidateInventory(
          String(inventoryPayload.inventory_item_id)
        );
        logger.info({ inventoryItemId: inventoryPayload.inventory_item_id }, "[Webhook] Invalidated inventory cache");
        break;
      }

      case "products/update": {
        const productPayload = payload as ProductUpdatePayload;
        await cacheInvalidator.invalidateProduct(String(productPayload.id));
        logger.info({ productId: productPayload.id, title: productPayload.title }, "[Webhook] Invalidated product cache");
        break;
      }

      case "products/delete": {
        const deletePayload = payload as ProductUpdatePayload;
        await cacheInvalidator.invalidateProduct(String(deletePayload.id));
        logger.info({ productId: deletePayload.id }, "[Webhook] Removed deleted product from cache");
        break;
      }

      case "orders/create": {
        const orderPayload = payload as OrderCreatePayload;
        for (const lineItem of orderPayload.line_items) {
          await cacheInvalidator.invalidateInventory(String(lineItem.variant_id));
        }
        logger.info({ orderNumber: orderPayload.order_number }, "[Webhook] Invalidated inventory for order");

        // Track AI-attributed orders for AARRR activation metrics
        // Note: First order detection would need a Redis flag check in production
        const isAiOrder = (payload as OrderCreatePayload & { note_attributes?: Array<{ name: string; value: string }> })
          .note_attributes?.some(attr => attr.name === 'ai_attribution_source' && attr.value === 'ai_agent');
        
        if (isAiOrder) {
          ServerAnalyticsEvents.aiAttributionRecorded(
            payload.shop,
            String(orderPayload.id),
            parseFloat(orderPayload.total_price),
            'USD',
            'mcp'
          );
        }
        break;
      }

      default:
        logger.info({ topic }, "[Webhook] Unhandled topic");
    }

    // Track webhook processed successfully
    const processingTime = Date.now() - startTime;
    ServerAnalyticsEvents.webhookProcessed(payload.shop, topic, processingTime);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    logger.error({ topic, error: errorMessage }, "[Webhook] Error processing");
  }
}

export function setupShopifyWebhooks(
  app: Express,
  webhookSecret: string,
  cacheInvalidator?: CacheInvalidator
): void {
  const hmacMiddleware = createHmacVerificationMiddleware(webhookSecret);

  app.post(
    "/webhooks/shopify",
    expressLib.raw({ type: "application/json" }),
    hmacMiddleware,
    (req: Request, res: Response) => {
      res.status(200).send("OK");

      const topic = req.headers["x-shopify-topic"] as string;
      const parsedBody = (req as Request & { parsedBody: ShopifyWebhookPayload })
        .parsedBody;

      setImmediate(() => {
        processWebhookAsync(topic, parsedBody, cacheInvalidator).catch((error) => {
          logger.error({ error }, "[Webhook] Async processing failed");
        });
      });
    }
  );

  app.get("/webhooks/health", (_req: Request, res: Response) => {
    res.json({
      status: "healthy",
      webhookEndpoint: "/webhooks/shopify",
      timestamp: new Date().toISOString(),
    });
  });

  logger.info("[Webhooks] Shopify webhook handler registered at /webhooks/shopify");
}
