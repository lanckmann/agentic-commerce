/**
 * Create Checkout Handler
 * Single Responsibility: Handle create_checkout_session MCP tool
 */

import { Tool } from "@modelcontextprotocol/sdk/types.js";
import { zodToJsonSchema } from "zod-to-json-schema";

import {
  CreateCheckoutSessionInputSchema,
  CreateCheckoutSessionInput,
} from "../../schemas/mcp.schemas.js";
import { UCPCheckoutSession, UCPCheckoutLineItem } from "../../types/ucp.types.js";
import { CartLineInput } from "../../types/shopify.types.js";
import {
  CheckoutProvider,
  MCPServerConfig,
  UTM_PARAMS,
  sanitizeErrorDetails,
  appendUtmParams,
} from "../ucpMappers.js";
import { notifyAgentCheckout } from "../../services/notificationService.js";
import { trackAiCart } from "../../services/analyticsService.js";
import { recordRecommendationToCart } from "../../services/recommendationAnalytics.js";
import { ServerAnalyticsEvents } from "../../lib/analytics.js";
import { idempotencyStore } from "../../cache/redisClient.js";
import crypto from "crypto";
import { ToolResult, makeError, makeSuccess } from "./types.js";

export function getCreateCheckoutSessionTool(): Tool {
  const jsonSchema = zodToJsonSchema(CreateCheckoutSessionInputSchema, {
    $refStrategy: "none",
  });

  return {
    name: "create_checkout_session",
    description:
      "Create a checkout session with the specified line items. Returns a UCP-compliant checkout session with payment URL, totals (including taxes), and fulfillment details from Shopify.",
    inputSchema: jsonSchema as Tool["inputSchema"],
  };
}

export async function handleCreateCheckoutSession(
  args: unknown,
  config: MCPServerConfig,
  checkoutProvider: CheckoutProvider | null
): Promise<ToolResult> {
  const parseResult = CreateCheckoutSessionInputSchema.safeParse(args);

  if (!parseResult.success) {
    return makeError("Invalid input parameters", parseResult.error.issues);
  }

  const input: CreateCheckoutSessionInput = parseResult.data;

  if (!checkoutProvider) {
    return makeError("Checkout provider not configured");
  }

  // ── Idempotency: prevent duplicate carts on agent retry ──────────────
  const agentId = (input as Record<string, unknown>).agent_id as string || "unknown-agent";
  const itemsHash = crypto.createHash("sha256")
    .update(JSON.stringify(input.line_items.map(i => ({ v: i.variant_id, q: i.quantity })).sort((a, b) => a.v.localeCompare(b.v))))
    .digest("hex")
    .slice(0, 16);
  const idempotencyKey = `checkout:${input.merchant_domain}:${agentId}:${itemsHash}`;
  const existing = await idempotencyStore.get(idempotencyKey);
  if (existing && existing.status === "success") {
    return makeSuccess({
      session_id: existing.orderId,
      status: "created",
      checkout_url: existing.statusPageUrl,
      _idempotent: true,
    });
  }

  const toolStartTime = Date.now();
  try {
    const cartLineItems: CartLineInput[] = input.line_items.map((item) => {
      const lineItem: CartLineInput = {
        merchandiseId: item.variant_id,
        quantity: item.quantity,
      };
      if (item.selling_plan_id) {
        lineItem.sellingPlanId = item.selling_plan_id;
      }
      return lineItem;
    });

    const cart = await checkoutProvider.createCart(
      input.merchant_domain,
      cartLineItems,
      input.discount_codes
    );

    const lineItems: UCPCheckoutLineItem[] = cart.lines.edges.map((edge) => {
      const line = edge.node;
      const currencyCode = line.cost.amountPerQuantity.currencyCode;

      return {
        item_id: line.merchandise.id,
        name: `${line.merchandise.product.title} - ${line.merchandise.title}`,
        quantity: line.quantity,
        unit_price: {
          value: parseFloat(line.cost.amountPerQuantity.amount),
          priceCurrency: currencyCode,
        },
        total_price: {
          value: parseFloat(line.cost.totalAmount.amount),
          priceCurrency: currencyCode,
        },
      };
    });

    const currencyCode = cart.cost.totalAmount.currencyCode;

    const checkoutSession: UCPCheckoutSession = {
      session_id: cart.id,
      status: "created",
      checkout_url: appendUtmParams(cart.checkoutUrl),
      line_items: lineItems,
      totals: {
        subtotal: {
          value: parseFloat(cart.cost.subtotalAmount.amount),
          priceCurrency: currencyCode,
        },
        tax: cart.cost.totalTaxAmount
          ? {
              value: parseFloat(cart.cost.totalTaxAmount.amount),
              priceCurrency: cart.cost.totalTaxAmount.currencyCode,
            }
          : null,
        shipping: null,
        total: {
          value: parseFloat(cart.cost.totalAmount.amount),
          priceCurrency: currencyCode,
        },
      },
      links: [
        {
          type: "privacy_policy",
          url: `${config.storeBaseUrl}/policies/privacy-policy`,
        },
        {
          type: "terms_of_service",
          url: `${config.storeBaseUrl}/policies/terms-of-service`,
        },
      ],
      metadata: {
        source: config.serverName ?? "agentic-catalog-server",
        timestamp: new Date().toISOString(),
        attribution: { ...UTM_PARAMS },
      },
    };

    // Store idempotency record (5 min TTL — covers agent retry window)
    await idempotencyStore.set(idempotencyKey, {
      orderId: cart.id,
      orderName: cart.id,
      status: "success",
      statusPageUrl: cart.checkoutUrl,
      totals: {
        subtotal: { amount: cart.cost.subtotalAmount.amount, currencyCode: cart.cost.subtotalAmount.currencyCode },
        tax: cart.cost.totalTaxAmount ? { amount: cart.cost.totalTaxAmount.amount, currencyCode: cart.cost.totalTaxAmount.currencyCode } : null,
        total: { amount: cart.cost.totalAmount.amount, currencyCode: cart.cost.totalAmount.currencyCode },
      },
      processedAt: new Date().toISOString(),
    }, 300);

    // Fire-and-forget: notify merchant about AI agent checkout creation
    if (input.merchant_domain) {
      const totalStr = `${checkoutSession.totals.total.value} ${checkoutSession.totals.total.priceCurrency}`;
      notifyAgentCheckout(
        input.merchant_domain,
        agentId,
        lineItems.length,
        totalStr
      ).catch(() => { /* non-critical */ });

      // PostHog: Track checkout created
      ServerAnalyticsEvents.checkoutCreated(
        input.merchant_domain,
        checkoutSession.session_id,
        lineItems.length,
        checkoutSession.totals.total.value,
        checkoutSession.totals.total.priceCurrency
      );

      // PostHog: Track MCP tool called
      ServerAnalyticsEvents.mcpToolCalled(
        input.merchant_domain,
        "create_checkout_session",
        Date.now() - toolStartTime,
        true,
        undefined,
        agentId
      );

      // Track AI funnel: cart stage
      const cartRevenue = typeof checkoutSession.totals.total.value === "number"
        ? checkoutSession.totals.total.value
        : parseFloat(String(checkoutSession.totals.total.value)) || 0;
      const cartCurrency = checkoutSession.totals.total.priceCurrency || "USD";
      trackAiCart(input.merchant_domain, agentId, undefined, cartRevenue, cartCurrency).catch(() => { /* non-critical */ });

      // Track recommendation feedback: cart event
      recordRecommendationToCart({
        agentId,
        merchantDomain: input.merchant_domain,
        productIds: lineItems.map((li) => li.item_id),
        fromSearchQuery: (input as Record<string, unknown>).search_query as string | undefined,
        timestamp: new Date().toISOString(),
      }).catch(() => { /* non-critical */ });
    }

    return makeSuccess(checkoutSession);
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error occurred";

    return makeError("Failed to create checkout session", sanitizeErrorDetails(errorMessage));
  }
}
