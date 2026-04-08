/**
 * Shopify Billing Service
 *
 * Implements a 4-tier pricing model using the Shopify Billing API exclusively.
 * All billing goes through appSubscriptionCreate / appUsageRecordCreate.
 *
 * Plans:
 *   - Free:       Limited features, push to upgrade
 *   - Starter:    $9.99/mo  — small merchants
 *   - Growth:     $23.99/mo — growing merchants
 *   - Enterprise: $99.99/mo — high-volume merchants
 */

import { logger } from "../utils/logger.js";
import { PLAN_CONFIGS, type PlanSlug as SharedPlanSlug } from "../shared/pricing.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type PlanSlug = SharedPlanSlug;

export interface PlanDefinition {
  slug: PlanSlug;
  name: string;
  /** Monthly price in USD (0 for free tier) */
  amount: number;
  currencyCode: string;
  interval: "EVERY_30_DAYS";
  /** Maximum AI-attributed orders per month (null = unlimited) */
  maxAiOrders: number | null;
  /** Maximum products that can be enriched by the semantic engine */
  maxProducts: number;
  /** Whether A2A messaging is enabled */
  a2aEnabled: boolean;
  /** Whether advanced analytics are enabled */
  advancedAnalytics: boolean;
  /** Priority support */
  prioritySupport: boolean;
  /** Usage cap for appUsageRecordCreate (if usage-based features exist) */
  usageCap: number;
  /** Terms displayed to the merchant during billing approval */
  usageTerms: string;
}

export interface ShopifyOrder {
  id: string;
  name: string;
  createdAt: string;
  totalPriceSet: {
    shopMoney: {
      amount: string;
      currencyCode: string;
    };
  };
  subtotalPriceSet: {
    shopMoney: {
      amount: string;
      currencyCode: string;
    };
  };
  financialStatus:
    | "pending"
    | "authorized"
    | "paid"
    | "partially_paid"
    | "refunded"
    | "partially_refunded"
    | "voided";
  fulfillmentStatus: "fulfilled" | "partial" | "unfulfilled" | "restocked" | null;
  cancelledAt: string | null;
  lineItems: ShopifyOrderLineItem[];
  refunds: ShopifyOrderRefund[];
  customAttributes: Array<{ key: string; value: string }>;
}

export interface ShopifyOrderLineItem {
  id: string;
  title: string;
  quantity: number;
  price: string;
}

export interface ShopifyOrderRefund {
  id: string;
  createdAt: string;
  totalRefundedSet: {
    shopMoney: {
      amount: string;
      currencyCode: string;
    };
  };
}

export interface AttributedOrder {
  orderId: string;
  orderName: string;
  createdAt: string;
  grossValue: number;
  refundedValue: number;
  netAttributedValue: number;
  attributionSource: string;
  attributionMedium: string;
  attributionCampaign: string;
  currency: string;
}

export interface BillingConfig {
  plan: PlanSlug;
  currency: string;
}

export interface MonthlyBillBreakdown {
  billingPeriod: {
    startDate: string;
    endDate: string;
  };
  plan: PlanDefinition;
  subscriptionFee: number;
  attributedOrders: AttributedOrder[];
  totalAttributedRevenue: number;
  totalAiOrders: number;
  limitReached: boolean;
  currency: string;
  metadata: {
    totalOrders: number;
    aiAttributedOrders: number;
    excludedRefundedOrders: number;
    generatedAt: string;
  };
}

// ---------------------------------------------------------------------------
// Plan Definitions
// ---------------------------------------------------------------------------

// Usage caps and terms are billing-specific, not shared with marketing
const USAGE_CAPS: Record<PlanSlug, { usageCap: number; usageTerms: string }> = {
  free: {
    usageCap: 0,
    usageTerms: `Free plan — limited to ${PLAN_CONFIGS.free.maxAiOrders} AI-attributed orders and ${PLAN_CONFIGS.free.maxProducts} products per month.`,
  },
  starter: {
    usageCap: 50,
    usageTerms: `Up to ${PLAN_CONFIGS.starter.maxAiOrders} AI-attributed orders and ${PLAN_CONFIGS.starter.maxProducts} products per month.`,
  },
  growth: {
    usageCap: 200,
    usageTerms: `Up to ${PLAN_CONFIGS.growth.maxAiOrders} AI-attributed orders, ${PLAN_CONFIGS.growth.maxProducts} products, A2A messaging, and advanced analytics.`,
  },
  enterprise: {
    usageCap: 1000,
    usageTerms: `Unlimited AI-attributed orders, ${PLAN_CONFIGS.enterprise.maxProducts.toLocaleString()} products, A2A messaging, advanced analytics, and priority support.`,
  },
};

function buildPlanDefinition(slug: PlanSlug): PlanDefinition {
  const cfg = PLAN_CONFIGS[slug];
  const usage = USAGE_CAPS[slug];
  return {
    slug,
    name: cfg.billingName,
    amount: cfg.price,
    currencyCode: "USD",
    interval: "EVERY_30_DAYS",
    maxAiOrders: cfg.maxAiOrders,
    maxProducts: cfg.maxProducts,
    a2aEnabled: cfg.a2aEnabled,
    advancedAnalytics: cfg.advancedAnalytics,
    prioritySupport: cfg.prioritySupport,
    usageCap: usage.usageCap,
    usageTerms: usage.usageTerms,
  };
}

export const PLANS: Record<PlanSlug, PlanDefinition> = {
  free: buildPlanDefinition("free"),
  starter: buildPlanDefinition("starter"),
  growth: buildPlanDefinition("growth"),
  enterprise: buildPlanDefinition("enterprise"),
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function getPlan(slug: PlanSlug): PlanDefinition {
  return PLANS[slug];
}

export function getPlanByName(name: string): PlanDefinition | undefined {
  return Object.values(PLANS).find((p) => p.name === name);
}

function isAiAttributedOrder(order: ShopifyOrder): boolean {
  if (!order.customAttributes || order.customAttributes.length === 0) {
    return false;
  }
  const sourceAttr = order.customAttributes.find(
    (attr) => attr.key === "ai_attribution_source"
  );
  return sourceAttr?.value === "ai_agent";
}

function isFullyRefundedOrCancelled(order: ShopifyOrder): boolean {
  if (order.cancelledAt !== null) return true;
  if (order.financialStatus === "refunded" || order.financialStatus === "voided") return true;
  return false;
}

function calculateRefundedAmount(order: ShopifyOrder): number {
  if (!order.refunds || order.refunds.length === 0) return 0;
  return order.refunds.reduce((total, refund) => {
    const amount = parseFloat(refund.totalRefundedSet.shopMoney.amount);
    return total + (isNaN(amount) ? 0 : amount);
  }, 0);
}

function extractAttributionData(order: ShopifyOrder): {
  source: string;
  medium: string;
  campaign: string;
} {
  const attrs = order.customAttributes || [];
  const source = attrs.find((a) => a.key === "ai_attribution_source")?.value || "unknown";
  const medium = attrs.find((a) => a.key === "ai_attribution_medium")?.value || "unknown";
  const campaign = attrs.find((a) => a.key === "ai_attribution_campaign")?.value || "unknown";
  return { source, medium, campaign };
}

// ---------------------------------------------------------------------------
// Core billing logic
// ---------------------------------------------------------------------------

export function calculateMonthlyBill(
  orders: ShopifyOrder[],
  planSlug: PlanSlug = "free"
): MonthlyBillBreakdown {
  const plan = getPlan(planSlug);
  const attributedOrders: AttributedOrder[] = [];
  let excludedRefundedOrders = 0;

  for (const order of orders) {
    if (!isAiAttributedOrder(order)) continue;

    if (isFullyRefundedOrCancelled(order)) {
      excludedRefundedOrders++;
      continue;
    }

    const grossValue = parseFloat(order.totalPriceSet.shopMoney.amount);
    const refundedValue = calculateRefundedAmount(order);
    const netAttributedValue = Math.max(0, grossValue - refundedValue);

    if (netAttributedValue <= 0) {
      excludedRefundedOrders++;
      continue;
    }

    const attribution = extractAttributionData(order);

    attributedOrders.push({
      orderId: order.id,
      orderName: order.name,
      createdAt: order.createdAt,
      grossValue,
      refundedValue,
      netAttributedValue,
      attributionSource: attribution.source,
      attributionMedium: attribution.medium,
      attributionCampaign: attribution.campaign,
      currency: order.totalPriceSet.shopMoney.currencyCode,
    });
  }

  const totalAttributedRevenue = attributedOrders.reduce(
    (sum, o) => sum + o.netAttributedValue,
    0
  );

  const limitReached =
    plan.maxAiOrders !== null && attributedOrders.length >= plan.maxAiOrders;

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0);

  return {
    billingPeriod: {
      startDate: startOfMonth.toISOString().split("T")[0],
      endDate: endOfMonth.toISOString().split("T")[0],
    },
    plan,
    subscriptionFee: plan.amount,
    attributedOrders,
    totalAttributedRevenue: Math.round(totalAttributedRevenue * 100) / 100,
    totalAiOrders: attributedOrders.length,
    limitReached,
    currency: plan.currencyCode,
    metadata: {
      totalOrders: orders.length,
      aiAttributedOrders: attributedOrders.length,
      excludedRefundedOrders,
      generatedAt: new Date().toISOString(),
    },
  };
}

export function formatBillingSummary(bill: MonthlyBillBreakdown): string {
  const lines = [
    `=== Monthly Billing Summary ===`,
    `Plan: ${bill.plan.name}`,
    `Period: ${bill.billingPeriod.startDate} to ${bill.billingPeriod.endDate}`,
    ``,
    `Subscription Fee: ${bill.currency} ${bill.subscriptionFee.toFixed(2)}/mo`,
    ``,
    `AI-Attributed Orders: ${bill.totalAiOrders}${bill.plan.maxAiOrders !== null ? ` / ${bill.plan.maxAiOrders}` : " (unlimited)"}`,
    `Total Attributed Revenue: ${bill.currency} ${bill.totalAttributedRevenue.toFixed(2)}`,
    bill.limitReached ? `⚠️  Order limit reached — consider upgrading your plan.` : "",
    ``,
    `─────────────────────────────`,
    `TOTAL: ${bill.currency} ${bill.subscriptionFee.toFixed(2)}/mo`,
    `─────────────────────────────`,
    ``,
    `Orders excluded (refunded/cancelled): ${bill.metadata.excludedRefundedOrders}`,
  ].filter(Boolean);

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Service class
// ---------------------------------------------------------------------------

export class ShopifyBillingService {
  private readonly planSlug: PlanSlug;

  constructor(planSlug: PlanSlug = "free") {
    this.planSlug = planSlug;
  }

  get plan(): PlanDefinition {
    return getPlan(this.planSlug);
  }

  calculateBill(orders: ShopifyOrder[]): MonthlyBillBreakdown {
    return calculateMonthlyBill(orders, this.planSlug);
  }

  isWithinLimits(aiOrderCount: number): boolean {
    if (this.plan.maxAiOrders === null) return true;
    return aiOrderCount < this.plan.maxAiOrders;
  }

  getRecommendedUpgrade(): PlanSlug | null {
    const slugs: PlanSlug[] = ["free", "starter", "growth", "enterprise"];
    const currentIdx = slugs.indexOf(this.planSlug);
    if (currentIdx < slugs.length - 1) return slugs[currentIdx + 1];
    return null;
  }
}

/** @deprecated Use ShopifyBillingService instead */
export class HybridBillingService extends ShopifyBillingService {
  constructor(config?: Partial<BillingConfig>) {
    super(config?.plan || "free");
    logger.warn("[Billing] HybridBillingService is deprecated — use ShopifyBillingService");
  }
}

export function createBillingService(planSlug: PlanSlug = "free"): ShopifyBillingService {
  return new ShopifyBillingService(planSlug);
}
