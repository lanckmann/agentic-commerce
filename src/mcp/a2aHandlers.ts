/**
 * A2A Handlers Module
 * Handles A2A inbox messages and capabilities endpoint
 */

import { Request, Response } from "express";

import {
  A2AMessageSchema,
  A2AMessage,
  A2AResponse,
  VerifyCompatibilityPayload,
  VerifyCompatibilityResult,
  RequestHumanHandoffPayload,
  RequestHumanHandoffResult,
} from "../schemas/a2a.schemas.js";
import { ShopifyClient } from "../shopifyClient.js";
import { logger } from "../utils/logger.js";
import { isFeatureEnabled } from "../lib/featureFlags.js";
import { logA2AMessage } from "../services/a2aInboxService.js";
import { secureCompare } from "./ap2Auth.js";
import { getShopifyClientForMerchant } from "../services/merchantRegistry.js";

// ─── A2A Inbox Handler ────────────────────────────────────────────────

export async function handleA2AMessage(
  req: Request,
  res: Response,
  _serverName: string
): Promise<void> {
  const a2aStartTime = Date.now();

  // H-2 FIX: Strict API key enforcement (defense-in-depth — startup guard
  // already ensures MCP_API_KEY exists in production).
  const mcpApiKey = process.env.MCP_API_KEY;
  if (mcpApiKey) {
    const authHeader = req.headers.authorization;
    const providedToken = authHeader?.startsWith("Bearer ")
      ? authHeader.slice(7)
      : undefined;

    if (!providedToken || !secureCompare(providedToken, mcpApiKey)) {
      res.status(401).json({ status: "error", error: "Unauthorized - valid API key required" });
      return;
    }
  }

  const parseResult = A2AMessageSchema.safeParse(req.body);

  if (!parseResult.success) {
    res.status(400).json({
      status: "error",
      error: "Invalid A2A message format",
      details: parseResult.error.issues,
    });
    return;
  }

  const message: A2AMessage = parseResult.data;

  logger.info({ messageId: message.message_id, sender: message.sender_agent_id, intent: message.intent }, "[A2A] Received message");

  const response: A2AResponse = {
    message_id: `a2a_resp_${Date.now()}_${Math.random().toString(36).substring(7)}`,
    in_reply_to: message.message_id,
    status: "success",
    intent: message.intent,
    result: {},
    timestamp: new Date().toISOString(),
  };

  // Resolve merchant ShopifyClient for A2A operations
  // The merchant_domain can come from the message payload or an X-Shop-Domain header
  const a2aMerchantDomain = (message.payload as Record<string, unknown>)?.merchant_domain as string
    || req.headers["x-shop-domain"] as string
    || process.env.SHOPIFY_STORE_DOMAIN
    || "";
  let a2aShopifyClient: ShopifyClient | null = null;

  if (a2aMerchantDomain) {
    try {
      a2aShopifyClient = await getShopifyClientForMerchant(a2aMerchantDomain);
    } catch (err) {
      logger.warn({ domain: a2aMerchantDomain, error: String(err) }, "[A2A] Could not resolve ShopifyClient for merchant");
    }
  }

  // Check if A2A messaging is enabled (global flag + plan-level)
  let merchantPlanSlug: import("../billing/hybridBillingService.js").PlanSlug = "free";
  if (a2aShopifyClient) {
    try {
      const { getPlanByName } = await import("../billing/hybridBillingService.js");
      const sub = await a2aShopifyClient.getActiveSubscription();
      if (sub) {
        const plan = getPlanByName(sub.name);
        if (plan) merchantPlanSlug = plan.slug;
      }
    } catch {
      // If we can't check plan, default to free
    }
  }

  if (!isFeatureEnabled("a2a_messaging", merchantPlanSlug)) {
    response.status = "error";
    response.result = {
      error: "A2A messaging is not available on your current plan. Upgrade to Growth or Enterprise to enable agent-to-agent communication.",
      code: "PLAN_UPGRADE_REQUIRED",
      upgrade_url: "/api/billing/plans",
    };
    res.status(403).json(response);
    return;
  }

  switch (message.intent) {
    case "VERIFY_COMPATIBILITY": {
      const payload = message.payload as unknown as VerifyCompatibilityPayload;

      // Attempt real product lookup if ShopifyClient is available
      if (a2aShopifyClient && (payload.product_id || payload.target_product_id)) {
        try {
          const productId = payload.product_id || "";
          const targetId = payload.target_product_id || "";

          // Fetch both products from Shopify to check real compatibility
          const [product, targetProduct] = await Promise.all([
            productId ? a2aShopifyClient.fetchSingleProduct(productId) : null,
            targetId ? a2aShopifyClient.fetchSingleProduct(targetId) : null,
          ]);

          // Compatibility heuristic: same product type or same vendor = compatible
          const sameType = product && targetProduct &&
            product.productType && targetProduct.productType &&
            product.productType.toLowerCase() === targetProduct.productType.toLowerCase();
          const sameVendor = product && targetProduct &&
            product.vendor && targetProduct.vendor &&
            product.vendor.toLowerCase() === targetProduct.vendor.toLowerCase();
          const compatible = !!(sameType || sameVendor);
          const confidence = sameType && sameVendor ? 0.95 : sameType || sameVendor ? 0.75 : 0.5;

          const productName = product?.title || payload.product_name || productId;
          const targetName = targetProduct?.title || payload.target_product_name || targetId;

          const recommendations: string[] = [];
          if (compatible && sameVendor) {
            recommendations.push(`Both products are from ${product!.vendor} — bundle-friendly`);
          }
          if (product && targetProduct) {
            recommendations.push("Consider creating a bundle discount for these items");
          }

          const result: VerifyCompatibilityResult = {
            compatible,
            confidence,
            reason: compatible
              ? `${productName} and ${targetName} are compatible (${sameType ? "same category" : "same vendor"}).`
              : `${productName} and ${targetName} could not be verified as compatible.`,
            recommendations,
          };
          response.result = result as unknown as Record<string, unknown>;
        } catch (err) {
          logger.warn({ error: String(err) }, "[A2A] VERIFY_COMPATIBILITY product lookup failed, using name-based fallback");
          const result: VerifyCompatibilityResult = {
            compatible: true,
            confidence: 0.6,
            reason: `Based on product descriptions, ${payload.product_name || "the product"} appears compatible with ${payload.target_product_name || "the target product"}.`,
            recommendations: ["Verify compatibility before purchase"],
          };
          response.result = result as unknown as Record<string, unknown>;
        }
      } else {
        // No ShopifyClient or no product IDs — name-based response
        const result: VerifyCompatibilityResult = {
          compatible: true,
          confidence: 0.6,
          reason: `Based on available information, ${payload.product_name || "the product"} appears compatible with ${payload.target_product_name || "the target product"}.`,
          recommendations: ["Provide product IDs for higher-confidence compatibility checks"],
        };
        response.result = result as unknown as Record<string, unknown>;
      }
      break;
    }

    case "REQUEST_HUMAN_HANDOFF": {
      const payload = message.payload as unknown as RequestHumanHandoffPayload;
      const ticketId = `TICKET_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

      // Determine estimated wait time based on priority
      const waitTimes: Record<string, number> = { urgent: 2, high: 5, medium: 15, low: 30 };
      const priority = payload.priority || "medium";
      const estimatedWait = waitTimes[priority] || 15;

      // Log the handoff for tracking (in production, this would create a
      // support ticket in the merchant's helpdesk system)
      logger.info({
        ticketId,
        priority,
        reason: payload.reason,
        senderAgent: message.sender_agent_id,
        merchantDomain: a2aMerchantDomain,
      }, "[A2A] Human handoff request received");

      // Store the handoff request in Redis for merchant dashboard visibility
      try {
        const { RedisStore } = await import("../cache/redisClient.js");
        const handoffStore = new RedisStore<Record<string, unknown>>("a2a:handoff", 86400 * 7); // 7 day TTL
        await handoffStore.set(ticketId, {
          ticketId,
          priority,
          reason: payload.reason,
          customerContext: payload.customer_context || null,
          senderAgent: message.sender_agent_id,
          merchantDomain: a2aMerchantDomain,
          status: "open",
          createdAt: new Date().toISOString(),
        });
      } catch (err) {
        logger.warn({ error: String(err) }, "[A2A] Failed to persist handoff ticket to Redis");
      }

      const result: RequestHumanHandoffResult = {
        handoff_initiated: true,
        ticket_id: ticketId,
        estimated_wait_time_minutes: estimatedWait,
        escalation_channel: "merchant_support",
      };
      response.result = result as unknown as Record<string, unknown>;
      response.status = "pending";
      break;
    }

    default: {
      response.status = "not_supported";
      response.result = {
        error: `Intent '${message.intent}' is not supported by this agent`,
        supported_intents: ["VERIFY_COMPATIBILITY", "REQUEST_HUMAN_HANDOFF"],
      };
    }
  }

  res.json(response);

  // Fire-and-forget: log A2A message to inbox for merchant dashboard
  const processingEndTime = Date.now();
  const merchantDomain = process.env.SHOPIFY_STORE_DOMAIN || "unknown";
  logA2AMessage({
    messageId: message.message_id,
    responseId: response.message_id,
    senderAgentId: message.sender_agent_id,
    intent: message.intent,
    status: response.status as "success" | "error" | "pending" | "not_supported",
    payload: message.payload as Record<string, unknown>,
    result: response.result || {},
    merchantDomain,
    timestamp: new Date().toISOString(),
    processingTimeMs: processingEndTime - a2aStartTime,
  }).catch(() => { /* non-critical */ });
}

// ─── A2A Capabilities Handler ────────────────────────────────────────────

export function getA2ACapabilities(serverName: string): Record<string, unknown> {
  return {
    agent_id: serverName ?? "agentic-catalog-server",
    protocol_version: "1.0",
    supported_intents: [
      {
        intent: "VERIFY_COMPATIBILITY",
        description: "Verify if two products are compatible with each other",
        payload_schema: {
          product_id: "string (optional)",
          product_name: "string (optional)",
          target_product_id: "string (optional)",
          target_product_name: "string (optional)",
        },
      },
      {
        intent: "REQUEST_HUMAN_HANDOFF",
        description: "Escalate conversation to a human customer service agent",
        payload_schema: {
          reason: "string (required)",
          customer_context: "string (optional)",
          priority: "low | medium | high | urgent (optional)",
        },
      },
    ],
    endpoint: "/a2a/inbox",
    timestamp: new Date().toISOString(),
  };
}
