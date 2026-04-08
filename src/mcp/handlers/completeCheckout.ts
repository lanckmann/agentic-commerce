/**
 * Complete Checkout Handler
 * Single Responsibility: Handle complete_checkout MCP tool
 */

import { Tool } from "@modelcontextprotocol/sdk/types.js";
import { zodToJsonSchema } from "zod-to-json-schema";

import {
  CompleteCheckoutInputSchema,
  CompleteCheckoutInput,
} from "../../schemas/mcp.schemas.js";
import { UCPCompletedCheckout } from "../../types/ucp.types.js";
import {
  CheckoutProvider,
  MCPServerConfig,
  sanitizeErrorDetails,
} from "../ucpMappers.js";
import { validateAP2Token } from "../ap2Auth.js";
import { trackAiOrder, recordFirstAiOrder } from "../../services/analyticsService.js";
import { sendFirstAiOrderEmail } from "../../services/emailService.js";
import { recordRecommendationConverted } from "../../services/recommendationAnalytics.js";
import { ServerAnalyticsEvents } from "../../lib/analytics.js";
import { getCachedMerchantPlan } from "../../webhooks/billingWebhook.js";
import { getPlan } from "../../billing/hybridBillingService.js";
import { getCurrentBillingPeriod } from "../../database/repositories/billingRepository.js";
import { logger } from "../../utils/logger.js";
import { ToolResult, makeError, makeSuccess } from "./types.js";

export function getCompleteCheckoutTool(): Tool {
  const jsonSchema = zodToJsonSchema(CompleteCheckoutInputSchema, {
    $refStrategy: "none",
  });

  return {
    name: "complete_checkout",
    description:
      "Finalize a checkout session. Verifies the AP2 mandate token, completes the draft order via Shopify, and returns the native Shopify checkout/confirmation URL for the customer to complete payment. Payment is always handled by Shopify's native checkout — never bypassed.",
    inputSchema: jsonSchema as Tool["inputSchema"],
  };
}

export async function handleCompleteCheckout(
  args: unknown,
  config: MCPServerConfig,
  checkoutProvider: CheckoutProvider | null
): Promise<ToolResult> {
  const parseResult = CompleteCheckoutInputSchema.safeParse(args);

  if (!parseResult.success) {
    return makeError("Invalid input parameters", parseResult.error.issues);
  }

  const input: CompleteCheckoutInput = parseResult.data;

  const ap2Validation = validateAP2Token(input.credential.token);
  if (!ap2Validation.valid) {
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({
            error: "AP2 token verification failed",
            code: "UNAUTHORIZED",
            details: ap2Validation.error,
          }),
        },
      ],
      isError: true,
    };
  }

  if (!checkoutProvider) {
    return makeError("Checkout provider not configured");
  }

  // ── Plan limit enforcement ──────────────────────────────────────
  try {
    const planSlug = await getCachedMerchantPlan(input.merchant_domain);
    const plan = getPlan(planSlug);
    if (plan.maxAiOrders !== null) {
      const billing = await getCurrentBillingPeriod(input.merchant_domain);
      const currentCount = billing?.aiOrderCount ?? 0;
      if (currentCount >= plan.maxAiOrders) {
        return makeError(
          `Monthly AI order limit reached (${currentCount}/${plan.maxAiOrders}). ` +
          `Upgrade from the ${plan.name} plan to continue.`,
          { code: "PLAN_LIMIT_REACHED", currentCount, limit: plan.maxAiOrders, plan: planSlug }
        );
      }
    }
  } catch (err) {
    // Non-blocking: if billing check fails, log and allow the checkout
    logger.warn({ error: err, merchant: input.merchant_domain }, "[Checkout] Plan limit check failed, allowing checkout");
  }

  const toolStartTime = Date.now();
  try {
    const result = await checkoutProvider.completeCheckoutWithToken(
      input.merchant_domain,
      {
        checkoutId: input.checkout_id,
        paymentToken: input.credential.token,
        idempotencyKey: input.idempotency_key,
      }
    );

    const completedCheckout: UCPCompletedCheckout = {
      checkout_id: input.checkout_id,
      order_id: result.orderId,
      status: result.status === "success" ? "completed" : result.status === "pending" ? "pending" : "failed",
      payment: {
        status: result.status === "pending" ? "requires_action" : result.status,
        transaction_id: result.transactionId,
        error_message: result.errorMessage,
        requires_action_url: result.statusPageUrl || undefined,
      },
      totals: {
        subtotal: {
          value: parseFloat(result.totals.subtotal.amount),
          priceCurrency: result.totals.subtotal.currencyCode,
        },
        tax: result.totals.tax
          ? {
              value: parseFloat(result.totals.tax.amount),
              priceCurrency: result.totals.tax.currencyCode,
            }
          : null,
        shipping: null,
        total: {
          value: parseFloat(result.totals.total.amount),
          priceCurrency: result.totals.total.currencyCode,
        },
      },
      order_confirmation_url: result.statusPageUrl || undefined,
      metadata: {
        source: config.serverName ?? "agentic-catalog-server",
        timestamp: new Date().toISOString(),
        idempotency_key: input.idempotency_key,
      },
    };

    // Fire-and-forget: Track AI funnel order stage + send first AI order email
    if (completedCheckout.status === "completed" && input.merchant_domain) {
      const agentId = (input as Record<string, unknown>).agent_id as string || "unknown-agent";
      const revenue = completedCheckout.totals.total.value;
      const currency = completedCheckout.totals.total.priceCurrency;
      trackAiOrder(input.merchant_domain, agentId, revenue, currency).catch(() => {});
      recordFirstAiOrder(input.merchant_domain).catch(() => {});

      // PostHog: Track checkout completed
      ServerAnalyticsEvents.checkoutCompleted(
        input.merchant_domain,
        input.checkout_id,
        completedCheckout.order_id || "",
        revenue,
        currency
      );

      // PostHog: Track MCP tool called
      ServerAnalyticsEvents.mcpToolCalled(
        input.merchant_domain,
        "complete_checkout",
        Date.now() - toolStartTime,
        true,
        undefined,
        agentId
      );

      // Track recommendation feedback: converted event
      recordRecommendationConverted({
        agentId,
        merchantDomain: input.merchant_domain,
        productIds: [input.checkout_id], // product IDs from the checkout
        revenue,
        currency,
        timestamp: new Date().toISOString(),
      }).catch(() => {});

      // Send first AI order email (dedup prevents repeat sends)
      const shopName = input.merchant_domain.replace(".myshopify.com", "");
      const merchantEmail = process.env.MERCHANT_EMAIL || `${shopName}@merchant.shopify.com`;
      sendFirstAiOrderEmail(
        input.merchant_domain,
        merchantEmail,
        shopName,
        completedCheckout.order_id || input.checkout_id,
        `${revenue} ${currency}`
      ).catch(() => {});
    }

    return makeSuccess(completedCheckout);
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error occurred";

    return makeError("Failed to complete checkout", sanitizeErrorDetails(errorMessage));
  }
}
