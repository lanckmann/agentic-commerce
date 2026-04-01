import crypto from "crypto";
import { UCPPrice } from "../types/ucp.types.js";
import { logger } from "../utils/logger.js";
import { fetchWithTimeout, validateWebhookUrl } from "../lib/security.js";

export interface UCPOrderLineItem {
  item_id: string;
  name: string;
  quantity: number;
  unit_price: UCPPrice;
  total_price: UCPPrice;
  gtin?: string;
}

export interface UCPOrderTotals {
  subtotal: UCPPrice;
  tax: UCPPrice | null;
  shipping: UCPPrice | null;
  total: UCPPrice;
}

export interface UCPFulfillmentEvent {
  status: "pending" | "processing" | "shipped" | "delivered" | "cancelled";
  carrier?: string;
  tracking_number?: string;
  tracking_url?: string;
  shipped_at?: string;
  delivered_at?: string;
  estimated_delivery?: string;
}

export interface UCPOrderEvent {
  event_type: "order.created" | "order.updated" | "order.fulfilled" | "order.cancelled";
  event_id: string;
  timestamp: string;
  order: {
    order_id: string;
    external_order_id: string;
    status: "pending" | "confirmed" | "processing" | "shipped" | "delivered" | "cancelled" | "refunded";
    line_items: UCPOrderLineItem[];
    totals: UCPOrderTotals;
    fulfillment?: UCPFulfillmentEvent;
    customer_reference?: string;
    attribution: {
      utm_source: string;
      utm_medium: string;
      utm_campaign: string;
      session_id?: string;
    };
  };
  merchant: {
    merchant_id: string;
    name: string;
  };
}

export interface PartnerConfig {
  partnerId: string;
  webhookUrl: string;
  webhookSecret: string;
  enabled: boolean;
}

export interface ShopifyFulfillment {
  id: number;
  status: string;
  tracking_company: string | null;
  tracking_number: string | null;
  tracking_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface ShopifyOrderForDispatch {
  id: number;
  name: string;
  financial_status: string;
  fulfillment_status: string | null;
  total_price: string;
  subtotal_price: string;
  total_tax: string;
  total_shipping_price_set?: {
    shop_money: {
      amount: string;
      currency_code: string;
    };
  };
  currency: string;
  line_items: Array<{
    id: number;
    variant_id: number;
    title: string;
    quantity: number;
    price: string;
    barcode?: string | null;
  }>;
  fulfillments: ShopifyFulfillment[];
  note_attributes: Array<{ name: string; value: string }>;
}

const partners = new Map<string, PartnerConfig>();

export function registerPartner(config: PartnerConfig): { success: boolean; error?: string } {
  // SECURITY FIX: Validate webhook URL against SSRF (no internal/private IPs)
  const urlCheck = validateWebhookUrl(config.webhookUrl);
  if (!urlCheck.valid) {
    logger.warn(
      { partnerId: config.partnerId, webhookUrl: config.webhookUrl, reason: urlCheck.reason },
      "[OrderDispatcher] Rejected partner registration: unsafe webhook URL"
    );
    return { success: false, error: `Invalid webhook URL: ${urlCheck.reason}` };
  }

  partners.set(config.partnerId, config);
  logger.info({ partnerId: config.partnerId }, "[OrderDispatcher] Registered partner");
  return { success: true };
}

export function unregisterPartner(partnerId: string): void {
  partners.delete(partnerId);
  logger.info({ partnerId }, "[OrderDispatcher] Unregistered partner");
}

function generateEventId(): string {
  return `evt_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;
}

function mapShopifyStatusToUCP(
  financialStatus: string,
  fulfillmentStatus: string | null
): UCPOrderEvent["order"]["status"] {
  if (financialStatus === "refunded") return "refunded";
  if (fulfillmentStatus === "fulfilled") return "delivered";
  if (fulfillmentStatus === "partial") return "shipped";
  if (financialStatus === "paid") return "confirmed";
  if (financialStatus === "pending") return "pending";
  return "processing";
}

function mapFulfillmentStatus(status: string): UCPFulfillmentEvent["status"] {
  switch (status.toLowerCase()) {
    case "success":
    case "fulfilled":
      return "delivered";
    case "in_transit":
      return "shipped";
    case "pending":
      return "pending";
    case "cancelled":
    case "failure":
      return "cancelled";
    default:
      return "processing";
  }
}

function extractAttribution(noteAttributes: Array<{ name: string; value: string }>): {
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  session_id?: string;
} {
  const attrs: Record<string, string> = {};

  for (const attr of noteAttributes) {
    if (attr.name.startsWith("ai_attribution_")) {
      const key = attr.name.replace("ai_attribution_", "");
      attrs[key] = attr.value;
    }
  }

  return {
    utm_source: attrs["source"] || "unknown",
    utm_medium: attrs["medium"] || "unknown",
    utm_campaign: attrs["campaign"] || "unknown",
    session_id: attrs["session_id"],
  };
}

export function buildUCPOrderEvent(
  order: ShopifyOrderForDispatch,
  eventType: UCPOrderEvent["event_type"],
  merchantId: string,
  merchantName: string
): UCPOrderEvent {
  const lineItems: UCPOrderLineItem[] = order.line_items.map((item) => ({
    item_id: String(item.variant_id),
    name: item.title,
    quantity: item.quantity,
    unit_price: {
      value: parseFloat(item.price),
      priceCurrency: order.currency,
    },
    total_price: {
      value: parseFloat(item.price) * item.quantity,
      priceCurrency: order.currency,
    },
    gtin: item.barcode || undefined,
  }));

  const totals: UCPOrderTotals = {
    subtotal: {
      value: parseFloat(order.subtotal_price),
      priceCurrency: order.currency,
    },
    tax: parseFloat(order.total_tax) > 0
      ? {
          value: parseFloat(order.total_tax),
          priceCurrency: order.currency,
        }
      : null,
    shipping: order.total_shipping_price_set
      ? {
          value: parseFloat(order.total_shipping_price_set.shop_money.amount),
          priceCurrency: order.total_shipping_price_set.shop_money.currency_code,
        }
      : null,
    total: {
      value: parseFloat(order.total_price),
      priceCurrency: order.currency,
    },
  };

  let fulfillment: UCPFulfillmentEvent | undefined;

  if (order.fulfillments && order.fulfillments.length > 0) {
    const latestFulfillment = order.fulfillments[order.fulfillments.length - 1];

    fulfillment = {
      status: mapFulfillmentStatus(latestFulfillment.status),
      carrier: latestFulfillment.tracking_company || undefined,
      tracking_number: latestFulfillment.tracking_number || undefined,
      tracking_url: latestFulfillment.tracking_url || undefined,
      shipped_at: latestFulfillment.created_at,
    };
  }

  const attribution = extractAttribution(order.note_attributes);

  return {
    event_type: eventType,
    event_id: generateEventId(),
    timestamp: new Date().toISOString(),
    order: {
      order_id: generateEventId(),
      external_order_id: order.name,
      status: mapShopifyStatusToUCP(order.financial_status, order.fulfillment_status),
      line_items: lineItems,
      totals: totals,
      fulfillment: fulfillment,
      attribution: attribution,
    },
    merchant: {
      merchant_id: merchantId,
      name: merchantName,
    },
  };
}

function validateUCPOrderEvent(event: UCPOrderEvent): boolean {
  if (!event.order.line_items || event.order.line_items.length === 0) {
    logger.error("[OrderDispatcher] Validation failed: line_items is required");
    return false;
  }

  if (!event.order.totals) {
    logger.error("[OrderDispatcher] Validation failed: totals is required");
    return false;
  }

  return true;
}

export async function dispatchOrderEvent(
  order: ShopifyOrderForDispatch,
  eventType: UCPOrderEvent["event_type"],
  merchantId: string,
  merchantName: string
): Promise<{ success: boolean; errors: string[] }> {
  const event = buildUCPOrderEvent(order, eventType, merchantId, merchantName);

  if (!validateUCPOrderEvent(event)) {
    return {
      success: false,
      errors: ["UCP validation failed: line_items and totals are required"],
    };
  }

  const errors: string[] = [];
  const enabledPartners = Array.from(partners.values()).filter((p) => p.enabled);

  if (enabledPartners.length === 0) {
    logger.info("[OrderDispatcher] No enabled partners to dispatch to");
    return { success: true, errors: [] };
  }

  for (const partner of enabledPartners) {
    const webhookUrl = `${partner.webhookUrl}/webhooks/partners/${partner.partnerId}/events/order`;

    try {
      // SECURITY FIX: Use fetchWithTimeout to prevent hung connections (30s timeout)
      const response = await fetchWithTimeout(webhookUrl, {
        method: "POST",
        timeoutMs: 30_000,
        headers: {
          "Content-Type": "application/json",
          "X-UCP-Event-Type": event.event_type,
          "X-UCP-Event-Id": event.event_id,
          "X-UCP-Signature": computeWebhookSignature(
            JSON.stringify(event),
            partner.webhookSecret
          ),
        },
        body: JSON.stringify(event),
      });

      if (!response.ok) {
        const errorText = await response.text();
        errors.push(`Partner ${partner.partnerId}: HTTP ${response.status} - ${errorText}`);
        logger.error({ partnerId: partner.partnerId, status: response.status }, "[OrderDispatcher] Failed to dispatch");
      } else {
        logger.info({ eventType: event.event_type, partnerId: partner.partnerId }, "[OrderDispatcher] Successfully dispatched");
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      errors.push(`Partner ${partner.partnerId}: ${errorMessage}`);
      logger.error({ partnerId: partner.partnerId, error: errorMessage }, "[OrderDispatcher] Error dispatching");
    }
  }

  return {
    success: errors.length === 0,
    errors,
  };
}

function computeWebhookSignature(payload: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

export async function handleShopifyOrderWebhook(
  topic: string,
  order: ShopifyOrderForDispatch,
  merchantId: string,
  merchantName: string
): Promise<void> {
  let eventType: UCPOrderEvent["event_type"];

  switch (topic) {
    case "orders/create":
      eventType = "order.created";
      break;
    case "orders/updated":
      eventType = "order.updated";
      break;
    case "orders/fulfilled":
      eventType = "order.fulfilled";
      break;
    case "orders/cancelled":
      eventType = "order.cancelled";
      break;
    default:
      logger.info({ topic }, "[OrderDispatcher] Ignoring unhandled topic");
      return;
  }

  const result = await dispatchOrderEvent(order, eventType, merchantId, merchantName);

  if (!result.success) {
    logger.error({ errors: result.errors }, "[OrderDispatcher] Dispatch errors");
  }
}
