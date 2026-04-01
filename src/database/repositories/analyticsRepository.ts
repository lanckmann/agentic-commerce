/**
 * Analytics Repository
 * 
 * PostgreSQL-backed analytics with efficient aggregation queries.
 * Maintains backward compatibility with existing AnalyticsService API.
 */

import { prisma } from "../prismaClient.js";
import { getMerchantId } from "./merchantRepository.js";
import { logger } from "../../utils/logger.js";
import { Decimal } from "@prisma/client/runtime/library";
import type { Prisma } from "@prisma/client";

// ─────────────────────────────────────────────────────────────────────────────
// Types (compatible with existing AnalyticsService)
// ─────────────────────────────────────────────────────────────────────────────

export type FunnelStage = "ai_view" | "ai_cart" | "ai_order";
export type RecoEventType = "reco_shown" | "reco_cart" | "reco_converted";
export type EventType = FunnelStage | RecoEventType;

export interface FunnelEvent {
  stage: FunnelStage;
  merchantDomain: string;
  agentId: string;
  productId?: string;
  sessionId?: string;
  revenue?: number;
  currency?: string;
  timestamp: string;
}

export interface DailyFunnelStats {
  date: string;
  ai_views: number;
  ai_carts: number;
  ai_orders: number;
  revenue: number;
  currency: string;
}

export interface FunnelSummary {
  period: { start: string; end: string };
  totals: {
    ai_views: number;
    ai_carts: number;
    ai_orders: number;
    total_revenue: number;
    currency: string;
  };
  conversion_rates: {
    view_to_cart: number;
    cart_to_order: number;
    view_to_order: number;
  };
  daily: DailyFunnelStats[];
  top_agents: Array<{ agentId: string; views: number; carts: number; orders: number }>;
  top_products: Array<{ productId: string; views: number; carts: number; orders: number }>;
}

export interface MerchantLifecycle {
  merchant_domain: string;
  merchant_installed_at: string;
  first_ai_order_at: string | null;
  time_to_first_value_hours: number | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function dateRange(days: number): string[] {
  const dates: string[] = [];
  const now = Date.now();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now - i * 86400000);
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}

// ─────────────────────────────────────────────────────────────────────────────
// Event Recording
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Record a funnel event
 */
export async function recordFunnelEvent(event: FunnelEvent): Promise<void> {
  const merchantId = await getMerchantId(event.merchantDomain);
  if (!merchantId) {
    logger.warn({ merchantDomain: event.merchantDomain }, "[AnalyticsRepo] Merchant not found");
    return;
  }

  const dateKey = event.timestamp.slice(0, 10);

  try {
    // Record individual event
    await prisma.analyticsEvent.create({
      data: {
        merchantId,
        eventType: event.stage,
        agentId: event.agentId || null,
        productId: event.productId || null,
        sessionId: event.sessionId || null,
        revenue: event.revenue ? new Decimal(event.revenue) : null,
        currency: event.currency || null,
        dateKey,
        timestamp: new Date(event.timestamp),
      },
    });

    // Update daily summary (upsert)
    const updateData: Prisma.AnalyticsDailySummaryUpdateInput = {
      updatedAt: new Date(),
    };

    const createData: Prisma.AnalyticsDailySummaryCreateInput = {
      merchantId,
      dateKey,
      aiViews: 0,
      aiCarts: 0,
      aiOrders: 0,
      revenue: new Decimal(0),
      currency: event.currency || "USD",
    };

    switch (event.stage) {
      case "ai_view":
        updateData.aiViews = { increment: 1 };
        createData.aiViews = 1;
        break;
      case "ai_cart":
        updateData.aiCarts = { increment: 1 };
        createData.aiCarts = 1;
        break;
      case "ai_order":
        updateData.aiOrders = { increment: 1 };
        updateData.revenue = { increment: event.revenue || 0 };
        createData.aiOrders = 1;
        createData.revenue = new Decimal(event.revenue || 0);
        break;
    }

    await prisma.analyticsDailySummary.upsert({
      where: {
        merchantId_dateKey: { merchantId, dateKey },
      },
      create: createData,
      update: updateData,
    });

    logger.debug(
      { stage: event.stage, merchant: event.merchantDomain },
      "[AnalyticsRepo] Event recorded"
    );
  } catch (error) {
    logger.error({ error, event }, "[AnalyticsRepo] Failed to record event");
  }
}

/**
 * Record recommendation events
 */
export async function recordRecoEvent(
  merchantDomain: string,
  eventType: RecoEventType,
  productIds: string[],
  agentId: string,
  options?: { revenue?: number; currency?: string; query?: string }
): Promise<void> {
  const merchantId = await getMerchantId(merchantDomain);
  if (!merchantId) return;

  const dateKey = todayKey();
  const timestamp = new Date();

  try {
    // Record individual events for each product
    await prisma.analyticsEvent.createMany({
      data: productIds.map((productId) => ({
        merchantId,
        eventType,
        agentId,
        productId,
        revenue: options?.revenue ? new Decimal(options.revenue / productIds.length) : null,
        currency: options?.currency || null,
        query: options?.query || null,
        dateKey,
        timestamp,
      })),
    });

    // Update daily summary
    const updateField =
      eventType === "reco_shown"
        ? "recoShown"
        : eventType === "reco_cart"
          ? "recoCarted"
          : "recoConverted";

    await prisma.analyticsDailySummary.upsert({
      where: { merchantId_dateKey: { merchantId, dateKey } },
      create: {
        merchantId,
        dateKey,
        [updateField]: productIds.length,
      },
      update: {
        [updateField]: { increment: productIds.length },
      },
    });
  } catch (error) {
    logger.error({ error }, "[AnalyticsRepo] Failed to record reco event");
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Funnel Querying
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Get funnel summary for a merchant
 */
export async function getFunnelSummary(
  merchantDomain: string,
  days: number = 30
): Promise<FunnelSummary> {
  const merchantId = await getMerchantId(merchantDomain);
  const dates = dateRange(days);

  if (!merchantId) {
    return emptyFunnelSummary(dates);
  }

  // Get daily summaries
  const summaries = await prisma.analyticsDailySummary.findMany({
    where: {
      merchantId,
      dateKey: { in: dates },
    },
    orderBy: { dateKey: "asc" },
  });

  // Build daily map
  const dailyMap = new Map(summaries.map((s) => [s.dateKey, s]));

  const daily: DailyFunnelStats[] = [];
  let totalViews = 0,
    totalCarts = 0,
    totalOrders = 0,
    totalRevenue = 0;
  let currency = "USD";

  for (const date of dates) {
    const summary = dailyMap.get(date);
    if (summary) {
      daily.push({
        date,
        ai_views: summary.aiViews,
        ai_carts: summary.aiCarts,
        ai_orders: summary.aiOrders,
        revenue: Number(summary.revenue),
        currency: summary.currency,
      });
      totalViews += summary.aiViews;
      totalCarts += summary.aiCarts;
      totalOrders += summary.aiOrders;
      totalRevenue += Number(summary.revenue);
      currency = summary.currency;
    } else {
      daily.push({
        date,
        ai_views: 0,
        ai_carts: 0,
        ai_orders: 0,
        revenue: 0,
        currency,
      });
    }
  }

  // Conversion rates
  const viewToCart = totalViews > 0 ? Math.round((totalCarts / totalViews) * 10000) / 100 : 0;
  const cartToOrder = totalCarts > 0 ? Math.round((totalOrders / totalCarts) * 10000) / 100 : 0;
  const viewToOrder = totalViews > 0 ? Math.round((totalOrders / totalViews) * 10000) / 100 : 0;

  // Top agents
  const topAgents = await prisma.analyticsEvent.groupBy({
    by: ["agentId"],
    where: {
      merchantId,
      dateKey: { in: dates },
      agentId: { not: null },
    },
    _count: { id: true },
    orderBy: { _count: { id: "desc" } },
    take: 10,
  });

  // Top products
  const topProducts = await prisma.analyticsEvent.groupBy({
    by: ["productId"],
    where: {
      merchantId,
      dateKey: { in: dates },
      productId: { not: null },
    },
    _count: { id: true },
    orderBy: { _count: { id: "desc" } },
    take: 10,
  });

  return {
    period: { start: dates[0], end: dates[dates.length - 1] },
    totals: {
      ai_views: totalViews,
      ai_carts: totalCarts,
      ai_orders: totalOrders,
      total_revenue: Math.round(totalRevenue * 100) / 100,
      currency,
    },
    conversion_rates: {
      view_to_cart: viewToCart,
      cart_to_order: cartToOrder,
      view_to_order: viewToOrder,
    },
    daily,
    top_agents: topAgents.map((a) => ({
      agentId: a.agentId!,
      views: a._count.id,
      carts: 0,
      orders: 0,
    })),
    top_products: topProducts.map((p) => ({
      productId: p.productId!,
      views: p._count.id,
      carts: 0,
      orders: 0,
    })),
  };
}

function emptyFunnelSummary(dates: string[]): FunnelSummary {
  return {
    period: { start: dates[0], end: dates[dates.length - 1] },
    totals: {
      ai_views: 0,
      ai_carts: 0,
      ai_orders: 0,
      total_revenue: 0,
      currency: "USD",
    },
    conversion_rates: {
      view_to_cart: 0,
      cart_to_order: 0,
      view_to_order: 0,
    },
    daily: dates.map((date) => ({
      date,
      ai_views: 0,
      ai_carts: 0,
      ai_orders: 0,
      revenue: 0,
      currency: "USD",
    })),
    top_agents: [],
    top_products: [],
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Lifecycle Tracking
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Record merchant install
 */
export async function recordMerchantInstall(merchantDomain: string): Promise<void> {
  const merchantId = await getMerchantId(merchantDomain);
  if (!merchantId) return;

  try {
    await prisma.merchantLifecycle.upsert({
      where: { merchantId },
      create: {
        merchantId,
        installedAt: new Date(),
      },
      update: {}, // No update if exists
    });
    logger.info({ merchantDomain }, "[AnalyticsRepo] Merchant install recorded");
  } catch (error) {
    logger.error({ error }, "[AnalyticsRepo] Failed to record install");
  }
}

/**
 * Record first AI order
 */
export async function recordFirstAiOrder(merchantDomain: string): Promise<void> {
  const merchantId = await getMerchantId(merchantDomain);
  if (!merchantId) return;

  try {
    const lifecycle = await prisma.merchantLifecycle.findUnique({
      where: { merchantId },
    });

    if (!lifecycle) {
      // Create with both timestamps
      await prisma.merchantLifecycle.create({
        data: {
          merchantId,
          installedAt: new Date(),
          firstAiOrderAt: new Date(),
          timeToFirstValueHours: 0,
        },
      });
      return;
    }

    if (lifecycle.firstAiOrderAt) return; // Already recorded

    const now = new Date();
    const hoursToValue =
      Math.round(((now.getTime() - lifecycle.installedAt.getTime()) / 3600000) * 100) / 100;

    await prisma.merchantLifecycle.update({
      where: { merchantId },
      data: {
        firstAiOrderAt: now,
        timeToFirstValueHours: hoursToValue,
      },
    });

    logger.info({ merchantDomain, hoursToValue }, "[AnalyticsRepo] First AI order recorded");
  } catch (error) {
    logger.error({ error }, "[AnalyticsRepo] Failed to record first order");
  }
}

/**
 * Get lifecycle for a merchant
 */
export async function getMerchantLifecycle(
  merchantDomain: string
): Promise<MerchantLifecycle | null> {
  const merchantId = await getMerchantId(merchantDomain);
  if (!merchantId) return null;

  const lifecycle = await prisma.merchantLifecycle.findUnique({
    where: { merchantId },
    include: { merchant: { select: { storeDomain: true } } },
  });

  if (!lifecycle) return null;

  return {
    merchant_domain: lifecycle.merchant.storeDomain,
    merchant_installed_at: lifecycle.installedAt.toISOString(),
    first_ai_order_at: lifecycle.firstAiOrderAt?.toISOString() || null,
    time_to_first_value_hours: lifecycle.timeToFirstValueHours,
  };
}

/**
 * Get lifecycle aggregation across all merchants
 */
export async function getLifecycleAggregation(): Promise<{
  total_merchants: number;
  merchants_with_first_order: number;
  activation_rate: number;
  median_time_to_value_hours: number | null;
  avg_time_to_value_hours: number | null;
}> {
  const total = await prisma.merchantLifecycle.count();
  const withOrder = await prisma.merchantLifecycle.count({
    where: { firstAiOrderAt: { not: null } },
  });

  const ttvValues = await prisma.merchantLifecycle.findMany({
    where: {
      timeToFirstValueHours: { not: null },
    },
    select: { timeToFirstValueHours: true },
    orderBy: { timeToFirstValueHours: "asc" },
  });

  const values = ttvValues
    .map((v) => v.timeToFirstValueHours!)
    .filter((v) => v >= 0);

  const median =
    values.length > 0
      ? values[Math.floor(values.length / 2)]
      : null;

  const avg =
    values.length > 0
      ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100
      : null;

  return {
    total_merchants: total,
    merchants_with_first_order: withOrder,
    activation_rate: total > 0 ? Math.round((withOrder / total) * 10000) / 100 : 0,
    median_time_to_value_hours: median,
    avg_time_to_value_hours: avg,
  };
}
