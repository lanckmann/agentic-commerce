/**
 * Analytics Service — Advanced AI Funnel Tracking
 * ────────────────────────────────────────────────
 * Tracks the full AI commerce funnel:
 *   1. AI View   — Agent searches/views a product
 *   2. AI Cart   — Agent creates a checkout session
 *   3. AI Order  — Checkout completes (order confirmed)
 *
 * Architecture: Uses repository pattern for data access abstraction.
 * The service depends on IAnalyticsRepository interface, allowing
 * future migration to PostgreSQL without modifying this code.
 */

import { logger } from "../utils/logger.js";
import { getAnalyticsRepository } from "../repositories/index.js";
import type { IAnalyticsRepository } from "../repositories/interfaces/IAnalyticsRepository.js";

// Re-export types from repository interface for backward compatibility
export type {
  DailyFunnelStats,
  MerchantLifecycle,
} from "../repositories/interfaces/IAnalyticsRepository.js";

import type {
  DailyFunnelStats,
  MerchantLifecycle,
} from "../repositories/interfaces/IAnalyticsRepository.js";

// ─── Types ───────────────────────────────────────────────────────────────────

export type FunnelStage = "ai_view" | "ai_cart" | "ai_order";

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

export interface LifecycleAggregation {
  total_merchants: number;
  merchants_with_first_order: number;
  merchants_without_first_order: number;
  activation_rate: number;
  median_time_to_value_hours: number | null;
  avg_time_to_value_hours: number | null;
  p90_time_to_value_hours: number | null;
  cohort_activation: {
    day_7: { count: number; percent: number };
    day_14: { count: number; percent: number };
    day_30: { count: number; percent: number };
  };
  recent_activations: Array<{
    merchant_domain: string;
    installed_at: string;
    first_order_at: string;
    hours_to_value: number;
  }>;
}

// ─── Repository Access ───────────────────────────────────────────────────────

let _repository: IAnalyticsRepository | null = null;

function getRepository(): IAnalyticsRepository {
  if (!_repository) {
    _repository = getAnalyticsRepository();
  }
  return _repository;
}

/**
 * Inject a custom repository (useful for testing)
 */
export function setAnalyticsRepository(repo: IAnalyticsRepository): void {
  _repository = repo;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function _todayKey(): string {
  return new Date().toISOString().slice(0, 10); // YYYY-MM-DD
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

// ─── Event Recording ─────────────────────────────────────────────────────────

/**
 * Record a funnel event (view, cart, or order).
 */
export async function recordFunnelEvent(event: FunnelEvent): Promise<void> {
  const repo = getRepository();
  const day = event.timestamp.slice(0, 10);

  try {
    // Update daily stats
    const existing = await repo.getDailyStats(event.merchantDomain, day);
    const stats: DailyFunnelStats = existing || {
      date: day,
      ai_views: 0,
      ai_carts: 0,
      ai_orders: 0,
      revenue: 0,
      currency: event.currency || "USD",
    };

    switch (event.stage) {
      case "ai_view":
        stats.ai_views++;
        break;
      case "ai_cart":
        stats.ai_carts++;
        break;
      case "ai_order":
        stats.ai_orders++;
        stats.revenue += event.revenue || 0;
        break;
    }

    await repo.saveDailyStats(event.merchantDomain, day, stats);

    // Update per-agent stats
    if (event.agentId) {
      const agentStats = (await repo.getAgentStats(event.merchantDomain, event.agentId, day)) || {};
      const field = event.stage === "ai_view" ? "views" : event.stage === "ai_cart" ? "carts" : "orders";
      agentStats[field] = (agentStats[field] || 0) + 1;
      await repo.saveAgentStats(event.merchantDomain, event.agentId, day, agentStats);
    }

    // Update per-product stats
    if (event.productId) {
      const productStats = (await repo.getProductStats(event.merchantDomain, event.productId, day)) || {};
      const field = event.stage === "ai_view" ? "views" : event.stage === "ai_cart" ? "carts" : "orders";
      productStats[field] = (productStats[field] || 0) + 1;
      await repo.saveProductStats(event.merchantDomain, event.productId, day, productStats);
    }

    logger.debug(
      { stage: event.stage, merchant: event.merchantDomain, agent: event.agentId },
      "[Analytics] Funnel event recorded"
    );
  } catch (error) {
    logger.error({ error, event: event.stage }, "[Analytics] Failed to record funnel event");
  }
}

// ─── Convenience Recorders ───────────────────────────────────────────────────

export async function trackAiView(
  merchantDomain: string,
  agentId: string,
  productId?: string
): Promise<void> {
  await recordFunnelEvent({
    stage: "ai_view",
    merchantDomain,
    agentId,
    productId,
    timestamp: new Date().toISOString(),
  });
}

export async function trackAiCart(
  merchantDomain: string,
  agentId: string,
  sessionId?: string,
  revenue?: number,
  currency?: string
): Promise<void> {
  await recordFunnelEvent({
    stage: "ai_cart",
    merchantDomain,
    agentId,
    sessionId,
    revenue,
    currency,
    timestamp: new Date().toISOString(),
  });
}

export async function trackAiOrder(
  merchantDomain: string,
  agentId: string,
  revenue: number,
  currency?: string,
  productId?: string
): Promise<void> {
  await recordFunnelEvent({
    stage: "ai_order",
    merchantDomain,
    agentId,
    productId,
    revenue,
    currency,
    timestamp: new Date().toISOString(),
  });
}

// ─── Funnel Querying ─────────────────────────────────────────────────────────

/**
 * Get the full funnel summary for a merchant over N days.
 */
export async function getFunnelSummary(
  merchantDomain: string,
  days: number = 30
): Promise<FunnelSummary> {
  const repo = getRepository();
  const dates = dateRange(days);
  const dailyResults: DailyFunnelStats[] = [];

  let totalViews = 0;
  let totalCarts = 0;
  let totalOrders = 0;
  let totalRevenue = 0;
  let currency = "USD";

  for (const date of dates) {
    try {
      const stats = await repo.getDailyStats(merchantDomain, date);
      if (stats) {
        dailyResults.push(stats);
        totalViews += stats.ai_views;
        totalCarts += stats.ai_carts;
        totalOrders += stats.ai_orders;
        totalRevenue += stats.revenue;
        currency = stats.currency || currency;
      } else {
        dailyResults.push({
          date,
          ai_views: 0,
          ai_carts: 0,
          ai_orders: 0,
          revenue: 0,
          currency,
        });
      }
    } catch {
      dailyResults.push({
        date,
        ai_views: 0,
        ai_carts: 0,
        ai_orders: 0,
        revenue: 0,
        currency,
      });
    }
  }

  // Compute conversion rates (avoid division by zero)
  const viewToCart = totalViews > 0 ? Math.round((totalCarts / totalViews) * 10000) / 100 : 0;
  const cartToOrder = totalCarts > 0 ? Math.round((totalOrders / totalCarts) * 10000) / 100 : 0;
  const viewToOrder = totalViews > 0 ? Math.round((totalOrders / totalViews) * 10000) / 100 : 0;

  return {
    period: {
      start: dates[0],
      end: dates[dates.length - 1],
    },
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
    daily: dailyResults,
    top_agents: [], // Populated on-demand via separate endpoint
    top_products: [], // Populated on-demand via separate endpoint
  };
}

// ─── Merchant Lifecycle Tracking ────────────────────────────────────────────
//
// Tracks the critical "time-to-first-value" metric:
//   merchant_installed_at  → when the merchant first registers
//   first_ai_order_at      → when the first AI-completed checkout occurs
//   time_to_first_value    → delta in hours
//
// Uses IAnalyticsRepository for data access abstraction.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Record merchant installation timestamp.
 * Uses setNX semantics — only the first call wins (idempotent).
 */
export async function recordMerchantInstall(merchantDomain: string): Promise<void> {
  const repo = getRepository();
  try {
    const existing = await repo.getLifecycle(merchantDomain);
    if (existing) {
      logger.debug({ merchantDomain }, "[Lifecycle] Merchant already tracked, skipping");
      return;
    }

    const lifecycle: MerchantLifecycle = {
      merchant_domain: merchantDomain,
      merchant_installed_at: new Date().toISOString(),
      first_ai_order_at: null,
      time_to_first_value_hours: null,
    };

    await repo.saveLifecycle(merchantDomain, lifecycle);
    await repo.addToLifecycleIndex(merchantDomain);

    logger.info({ merchantDomain }, "[Lifecycle] Merchant install recorded");
  } catch (error) {
    logger.error({ error, merchantDomain }, "[Lifecycle] Failed to record merchant install");
  }
}

/**
 * Record the first AI order for a merchant.
 * Only updates if first_ai_order_at is still null (idempotent).
 */
export async function recordFirstAiOrder(merchantDomain: string): Promise<void> {
  const repo = getRepository();
  try {
    const lifecycle = await repo.getLifecycle(merchantDomain);
    if (!lifecycle) {
      // Merchant not tracked yet — record install now, then the order
      logger.warn({ merchantDomain }, "[Lifecycle] First order before tracked install, recording both");
      const now = new Date().toISOString();
      const newLifecycle: MerchantLifecycle = {
        merchant_domain: merchantDomain,
        merchant_installed_at: now, // best-effort
        first_ai_order_at: now,
        time_to_first_value_hours: 0,
      };
      await repo.saveLifecycle(merchantDomain, newLifecycle);
      await repo.addToLifecycleIndex(merchantDomain);
      return;
    }

    // Already has first order — skip
    if (lifecycle.first_ai_order_at) {
      return;
    }

    const now = new Date();
    const installedAt = new Date(lifecycle.merchant_installed_at);
    const hoursToValue = Math.round(((now.getTime() - installedAt.getTime()) / 3600000) * 100) / 100;

    lifecycle.first_ai_order_at = now.toISOString();
    lifecycle.time_to_first_value_hours = hoursToValue;

    await repo.saveLifecycle(merchantDomain, lifecycle);

    logger.info(
      { merchantDomain, hoursToValue },
      "[Lifecycle] First AI order recorded — time-to-value calculated"
    );
  } catch (error) {
    logger.error({ error, merchantDomain }, "[Lifecycle] Failed to record first AI order");
  }
}

/**
 * Get lifecycle data for a single merchant.
 */
export async function getMerchantLifecycle(merchantDomain: string): Promise<MerchantLifecycle | null> {
  return getRepository().getLifecycle(merchantDomain);
}

/**
 * Aggregate lifecycle metrics across all tracked merchants.
 */
export async function getLifecycleAggregation(): Promise<LifecycleAggregation> {
  const repo = getRepository();
  const index = await repo.getLifecycleIndex();

  const allLifecycles: MerchantLifecycle[] = [];
  for (const domain of index) {
    const lc = await repo.getLifecycle(domain);
    if (lc) allLifecycles.push(lc);
  }

  const totalMerchants = allLifecycles.length;
  const withOrder = allLifecycles.filter((lc) => lc.first_ai_order_at !== null);
  const withoutOrder = allLifecycles.filter((lc) => lc.first_ai_order_at === null);

  // Compute time-to-value stats
  const ttvValues = withOrder
    .map((lc) => lc.time_to_first_value_hours!)
    .filter((h) => h >= 0)
    .sort((a, b) => a - b);

  const median = computeMedian(ttvValues);
  const avg = ttvValues.length > 0
    ? Math.round((ttvValues.reduce((s, v) => s + v, 0) / ttvValues.length) * 100) / 100
    : null;
  const p90 = ttvValues.length > 0
    ? ttvValues[Math.floor(ttvValues.length * 0.9)]
    : null;

  // Cohort activation: % merchants who got first order within N days
  const now = Date.now();
  const cohort7 = computeCohortActivation(allLifecycles, 7, now);
  const cohort14 = computeCohortActivation(allLifecycles, 14, now);
  const cohort30 = computeCohortActivation(allLifecycles, 30, now);

  // Recent activations (last 10)
  const recentActivations = withOrder
    .sort((a, b) => new Date(b.first_ai_order_at!).getTime() - new Date(a.first_ai_order_at!).getTime())
    .slice(0, 10)
    .map((lc) => ({
      merchant_domain: lc.merchant_domain,
      installed_at: lc.merchant_installed_at,
      first_order_at: lc.first_ai_order_at!,
      hours_to_value: lc.time_to_first_value_hours!,
    }));

  return {
    total_merchants: totalMerchants,
    merchants_with_first_order: withOrder.length,
    merchants_without_first_order: withoutOrder.length,
    activation_rate: totalMerchants > 0
      ? Math.round((withOrder.length / totalMerchants) * 10000) / 100
      : 0,
    median_time_to_value_hours: median,
    avg_time_to_value_hours: avg,
    p90_time_to_value_hours: p90 !== undefined ? p90 : null,
    cohort_activation: {
      day_7: cohort7,
      day_14: cohort14,
      day_30: cohort30,
    },
    recent_activations: recentActivations,
  };
}

// ─── Lifecycle Helpers ──────────────────────────────────────────────────────

function computeMedian(sorted: number[]): number | null {
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 100) / 100;
  }
  return sorted[mid];
}

function computeCohortActivation(
  lifecycles: MerchantLifecycle[],
  windowDays: number,
  nowMs: number
): { count: number; percent: number } {
  // Merchants who installed at least windowDays ago
  const cutoffMs = nowMs - windowDays * 86400000;
  const eligible = lifecycles.filter(
    (lc) => new Date(lc.merchant_installed_at).getTime() <= cutoffMs
  );

  if (eligible.length === 0) return { count: 0, percent: 0 };

  const activated = eligible.filter((lc) => {
    if (!lc.first_ai_order_at) return false;
    const orderMs = new Date(lc.first_ai_order_at).getTime();
    const installMs = new Date(lc.merchant_installed_at).getTime();
    return (orderMs - installMs) <= windowDays * 86400000;
  });

  return {
    count: activated.length,
    percent: Math.round((activated.length / eligible.length) * 10000) / 100,
  };
}
