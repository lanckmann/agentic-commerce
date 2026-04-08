/**
 * Recommendation Analytics Service
 * ─────────────────────────────────────────────────────────────────────
 * Tracks the feedback loop: recommendation → cart → conversion.
 *
 * Three events are recorded in Redis:
 *   1. recommendation_shown   — products returned by search_catalog
 *   2. recommendation_to_cart — products added to a checkout session
 *   3. recommendation_converted — products in a completed checkout
 *
 * Redis schema (all keys have a 90-day TTL):
 *   analytics:reco:shown:{date}       → HASH  { productId → showCount }
 *   analytics:reco:cart:{date}        → HASH  { productId → cartCount }
 *   analytics:reco:converted:{date}   → HASH  { productId → convertedCount }
 *   analytics:reco:revenue:{date}     → HASH  { productId → totalRevenue }
 *   analytics:reco:queries:{date}     → HASH  { productId → lastQuery }
 *   analytics:reco:agents:{date}      → HASH  { productId → agentId }
 *   analytics:reco:events:{date}      → LIST  [ JSON event objects ]
 *
 * The service computes:
 *   - Conversion rate per enriched product (shown → converted)
 *   - Cart rate per enriched product (shown → cart)
 *   - Top performing enrichments (highest conversion rate)
 *   - Worst performing enrichments (shown but never purchased)
 *   - Revenue attribution per product
 *
 * This feedback data will be the basis for reinforcement learning (phase 2).
 */

import { logger } from "../utils/logger.js";
import { RedisStore } from "../cache/redisClient.js";
import type { ABTestGroup } from "./recommendationEngine.js";

// ─── Constants ────────────────────────────────────────────────────────────

const TTL_90_DAYS = 86400 * 90;
const TTL_6_HOURS = 21600; // Cache for product scores

// ─── Types ────────────────────────────────────────────────────────────────

export interface RecoShownEvent {
  agentId: string;
  merchantDomain: string;
  productIds: string[];
  query: string;
  timestamp: string;
  abGroup?: ABTestGroup;
  sessionId?: string;
}

export interface RecoCartEvent {
  agentId: string;
  merchantDomain: string;
  productIds: string[];
  fromSearchQuery?: string;
  timestamp: string;
  abGroup?: ABTestGroup;
  sessionId?: string;
}

export interface RecoConvertedEvent {
  agentId: string;
  merchantDomain: string;
  productIds: string[];
  revenue: number;
  currency: string;
  timestamp: string;
  abGroup?: ABTestGroup;
  sessionId?: string;
}

export interface ProductRecoStats {
  productId: string;
  shown: number;
  carted: number;
  converted: number;
  revenue: number;
  cartRate: number;       // carted / shown
  conversionRate: number; // converted / shown
}

export interface RecoAnalyticsReport {
  period: { start: string; end: string; days: number };
  summary: {
    totalShown: number;
    totalCarted: number;
    totalConverted: number;
    totalRevenue: number;
    overallCartRate: number;
    overallConversionRate: number;
  };
  topPerformers: ProductRecoStats[];
  worstPerformers: ProductRecoStats[];
  allProducts: ProductRecoStats[];
  generatedAt: string;
}

// ─── Redis Stores ─────────────────────────────────────────────────────────

const shownStore = new RedisStore<Record<string, number>>(
  "analytics:reco:shown",
  TTL_90_DAYS
);

const cartStore = new RedisStore<Record<string, number>>(
  "analytics:reco:cart",
  TTL_90_DAYS
);

const convertedStore = new RedisStore<Record<string, number>>(
  "analytics:reco:converted",
  TTL_90_DAYS
);

const revenueStore = new RedisStore<Record<string, number>>(
  "analytics:reco:revenue",
  TTL_90_DAYS
);

const eventsStore = new RedisStore<Array<Record<string, unknown>>>(
  "analytics:reco:events",
  TTL_90_DAYS
);

// Product scores cache per merchant (6h TTL)
const productScoresStore = new RedisStore<{
  scores: Record<string, number>;
  metadata: {
    totalProducts: number;
    avgScore: number;
    computedAt: string;
  };
}>("analytics:reco:scores", TTL_6_HOURS);

// CTR tracking per merchant
const ctrStore = new RedisStore<{
  shown: number;
  clicked: number;
  ctr: number;
  updatedAt: string;
}>("analytics:reco:ctr", TTL_90_DAYS);

// ─── Helpers ──────────────────────────────────────────────────────────────

function _todayKey(): string {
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

// ─── Per-Agent Rate Limiting for Score Updates ────────────────────────────

const MAX_AGENT_SHOWN_EVENTS_PER_DAY = 500;
const agentShownCountStore = new RedisStore<number>("analytics:reco:agent-shown-cap", 86400);

// ─── Event Recording ──────────────────────────────────────────────────────

/**
 * Record a "recommendation_shown" event.
 * Called after search_catalog returns products to an AI agent.
 * Per-agent daily cap prevents a single agent from inflating shown counts.
 */
export async function recordRecommendationShown(event: RecoShownEvent): Promise<void> {
  const day = event.timestamp.slice(0, 10);
  try {
    // Cap per-agent influence: skip score update if agent exceeded daily limit
    const agentKey = `${event.agentId}:${day}`;
    const agentCount = (await agentShownCountStore.get(agentKey)) || 0;
    if (agentCount >= MAX_AGENT_SHOWN_EVENTS_PER_DAY) {
      logger.debug({ agent: event.agentId, day }, "[RecoAnalytics] Agent daily shown cap reached, skipping score update");
      return;
    }
    await agentShownCountStore.set(agentKey, agentCount + 1);

    const existing = (await shownStore.get(day)) || {};
    for (const pid of event.productIds) {
      existing[pid] = (existing[pid] || 0) + 1;
    }
    await shownStore.set(day, existing);

    // Append to daily events log with A/B group
    const events = (await eventsStore.get(day)) || [];
    events.push({
      type: "recommendation_shown",
      agentId: event.agentId,
      merchantDomain: event.merchantDomain,
      productIds: event.productIds,
      query: event.query,
      timestamp: event.timestamp,
      abGroup: event.abGroup || "treatment",
      sessionId: event.sessionId,
    });
    await eventsStore.set(day, events);

    // Record A/B test event if group is specified
    if (event.abGroup) {
      const { recordABTestEvent } = await import("./recommendationEngine.js");
      await recordABTestEvent(event.abGroup, "shown");
    }

    logger.debug(
      { products: event.productIds.length, agent: event.agentId, abGroup: event.abGroup },
      "[RecoAnalytics] recommendation_shown recorded"
    );
  } catch (error) {
    logger.error({ error }, "[RecoAnalytics] Failed to record recommendation_shown");
  }
}

/**
 * Record a "recommendation_to_cart" event.
 * Called when products are added to a checkout session.
 */
export async function recordRecommendationToCart(event: RecoCartEvent): Promise<void> {
  const day = event.timestamp.slice(0, 10);
  try {
    const existing = (await cartStore.get(day)) || {};
    for (const pid of event.productIds) {
      existing[pid] = (existing[pid] || 0) + 1;
    }
    await cartStore.set(day, existing);

    const events = (await eventsStore.get(day)) || [];
    events.push({
      type: "recommendation_to_cart",
      agentId: event.agentId,
      merchantDomain: event.merchantDomain,
      productIds: event.productIds,
      fromSearchQuery: event.fromSearchQuery,
      timestamp: event.timestamp,
      abGroup: event.abGroup || "treatment",
      sessionId: event.sessionId,
    });
    await eventsStore.set(day, events);

    // Record A/B test event if group is specified
    if (event.abGroup) {
      const { recordABTestEvent } = await import("./recommendationEngine.js");
      await recordABTestEvent(event.abGroup, "carted");
    }

    logger.debug(
      { products: event.productIds.length, agent: event.agentId, abGroup: event.abGroup },
      "[RecoAnalytics] recommendation_to_cart recorded"
    );
  } catch (error) {
    logger.error({ error }, "[RecoAnalytics] Failed to record recommendation_to_cart");
  }
}

/**
 * Record a "recommendation_converted" event.
 * Called when a checkout completes successfully.
 */
export async function recordRecommendationConverted(event: RecoConvertedEvent): Promise<void> {
  const day = event.timestamp.slice(0, 10);
  try {
    const existing = (await convertedStore.get(day)) || {};
    for (const pid of event.productIds) {
      existing[pid] = (existing[pid] || 0) + 1;
    }
    await convertedStore.set(day, existing);

    // Track revenue per product (split evenly across products in the order)
    const revenuePerProduct = event.productIds.length > 0
      ? event.revenue / event.productIds.length
      : 0;
    const existingRevenue = (await revenueStore.get(day)) || {};
    for (const pid of event.productIds) {
      existingRevenue[pid] = (existingRevenue[pid] || 0) + revenuePerProduct;
    }
    await revenueStore.set(day, existingRevenue);

    const events = (await eventsStore.get(day)) || [];
    events.push({
      type: "recommendation_converted",
      agentId: event.agentId,
      merchantDomain: event.merchantDomain,
      productIds: event.productIds,
      revenue: event.revenue,
      currency: event.currency,
      timestamp: event.timestamp,
      abGroup: event.abGroup || "treatment",
      sessionId: event.sessionId,
    });
    await eventsStore.set(day, events);

    // Record A/B test event if group is specified
    if (event.abGroup) {
      const { recordABTestEvent } = await import("./recommendationEngine.js");
      await recordABTestEvent(event.abGroup, "converted", event.revenue);
    }

    logger.debug(
      { products: event.productIds.length, revenue: event.revenue, agent: event.agentId, abGroup: event.abGroup },
      "[RecoAnalytics] recommendation_converted recorded"
    );
  } catch (error) {
    logger.error({ error }, "[RecoAnalytics] Failed to record recommendation_converted");
  }
}

// ─── Analytics Computation ────────────────────────────────────────────────

/**
 * Aggregate product recommendation stats over a date range.
 */
// ─── Product Scoring for Feedback Loop ────────────────────────────────────

export interface ProductScore {
  productId: string;
  score: number;
  shown: number;
  carted: number;
  converted: number;
  isNewProduct: boolean; // Never recommended before
}

export interface ProductScoresResult {
  scores: Map<string, number>;
  metadata: {
    totalProducts: number;
    avgScore: number;
    computedAt: string;
    fromCache: boolean;
  };
  newProductIds: Set<string>; // Products never shown (for diversity injection)
}

/**
 * Get product scores for feedback loop.
 * Score formula: (converted * 10 + carted * 3 + shown * 1) / total_shown
 * 
 * - High converters get boosted
 * - Products seen often but never converted get penalized
 * - Returns products never recommended for diversity injection
 * 
 * @param merchantDomain - The merchant's domain to filter events
 * @param forceRefresh - Bypass cache and recompute scores
 */
export async function getProductScores(
  merchantDomain: string,
  forceRefresh: boolean = false
): Promise<ProductScoresResult> {
  const cacheKey = `merchant:${merchantDomain}`;

  // Check cache first (unless force refresh)
  if (!forceRefresh) {
    const cached = await productScoresStore.get(cacheKey);
    if (cached) {
      const scoresMap = new Map<string, number>();
      for (const [pid, score] of Object.entries(cached.scores)) {
        scoresMap.set(pid, score);
      }
      return {
        scores: scoresMap,
        metadata: { ...cached.metadata, fromCache: true },
        newProductIds: new Set(), // Will be computed by engine if needed
      };
    }
  }

  // Compute fresh scores from last 30 days
  const dates = dateRange(30);
  const productMap = new Map<string, {
    shown: number;
    carted: number;
    converted: number;
  }>();

  // Track products seen per merchant from events
  const merchantProductIds = new Set<string>();

  for (const date of dates) {
    // Get events for this day to filter by merchant
    const events = await eventsStore.get(date);
    if (events) {
      for (const event of events) {
        if (event.merchantDomain !== merchantDomain) continue;
        
        const productIds = event.productIds as string[];
        if (!productIds) continue;

        for (const pid of productIds) {
          merchantProductIds.add(pid);
          const entry = productMap.get(pid) || { shown: 0, carted: 0, converted: 0 };
          
          switch (event.type) {
            case "recommendation_shown":
              entry.shown++;
              break;
            case "recommendation_to_cart":
              entry.carted++;
              break;
            case "recommendation_converted":
              entry.converted++;
              break;
          }
          
          productMap.set(pid, entry);
        }
      }
    }
  }

  // Calculate scores
  const scoresMap = new Map<string, number>();
  let totalScore = 0;
  let scoredCount = 0;

  for (const [productId, data] of productMap.entries()) {
    if (data.shown === 0) continue;
    
    // Score formula: (converted * 10 + carted * 3 + shown * 1) / total_shown
    // This rewards conversion heavily, carts moderately, and penalizes high-show-no-convert
    const rawScore = (data.converted * 10 + data.carted * 3 + data.shown * 1);
    const score = rawScore / data.shown;
    
    scoresMap.set(productId, Math.round(score * 1000) / 1000);
    totalScore += score;
    scoredCount++;
  }

  const avgScore = scoredCount > 0 ? Math.round((totalScore / scoredCount) * 1000) / 1000 : 0;
  const computedAt = new Date().toISOString();

  // Cache the results
  const scoresObj: Record<string, number> = {};
  for (const [pid, score] of scoresMap.entries()) {
    scoresObj[pid] = score;
  }

  await productScoresStore.set(cacheKey, {
    scores: scoresObj,
    metadata: {
      totalProducts: scoresMap.size,
      avgScore,
      computedAt,
    },
  });

  logger.info(
    {
      merchant: merchantDomain,
      totalProducts: scoresMap.size,
      avgScore,
    },
    "[RecoAnalytics] Product scores computed"
  );

  return {
    scores: scoresMap,
    metadata: {
      totalProducts: scoresMap.size,
      avgScore,
      computedAt,
      fromCache: false,
    },
    newProductIds: new Set(), // Engine will identify new products from catalog
  };
}

/**
 * Get products that have been shown but never converted (low performers).
 * These should be penalized in recommendations.
 */
export async function getLowPerformers(
  merchantDomain: string,
  minShown: number = 5
): Promise<Set<string>> {
  const _result = await getProductScores(merchantDomain);
  const lowPerformers = new Set<string>();

  const dates = dateRange(30);
  const productStats = new Map<string, { shown: number; converted: number }>();

  for (const date of dates) {
    const events = await eventsStore.get(date);
    if (events) {
      for (const event of events) {
        if (event.merchantDomain !== merchantDomain) continue;
        const productIds = event.productIds as string[];
        if (!productIds) continue;

        for (const pid of productIds) {
          const stats = productStats.get(pid) || { shown: 0, converted: 0 };
          if (event.type === "recommendation_shown") stats.shown++;
          if (event.type === "recommendation_converted") stats.converted++;
          productStats.set(pid, stats);
        }
      }
    }
  }

  for (const [pid, stats] of productStats.entries()) {
    // Products shown >= minShown times but never converted
    if (stats.shown >= minShown && stats.converted === 0) {
      lowPerformers.add(pid);
    }
  }

  return lowPerformers;
}

/**
 * Refresh product scores for a merchant (called by scheduled task).
 */
export async function refreshProductScores(merchantDomain: string): Promise<void> {
  await getProductScores(merchantDomain, true);
}

/**
 * Refresh scores for all active merchants.
 */
export async function refreshAllMerchantScores(): Promise<{ refreshed: number; errors: number }> {
  // Get unique merchants from recent events
  const dates = dateRange(7); // Last 7 days of activity
  const activeMerchants = new Set<string>();

  for (const date of dates) {
    const events = await eventsStore.get(date);
    if (events) {
      for (const event of events) {
        if (event.merchantDomain) {
          activeMerchants.add(event.merchantDomain as string);
        }
      }
    }
  }

  let refreshed = 0;
  let errors = 0;

  for (const merchant of activeMerchants) {
    try {
      await refreshProductScores(merchant);
      refreshed++;
    } catch (error) {
      logger.error({ merchant, error }, "[RecoAnalytics] Failed to refresh scores");
      errors++;
    }
  }

  logger.info(
    { refreshed, errors, totalMerchants: activeMerchants.size },
    "[RecoAnalytics] All merchant scores refreshed"
  );

  return { refreshed, errors };
}

// ─── CTR Tracking ─────────────────────────────────────────────────────────

/**
 * Record a click-through event for CTR calculation.
 */
export async function recordRecommendationClick(
  merchantDomain: string,
  _productId: string
): Promise<void> {
  const cacheKey = `ctr:${merchantDomain}`;
  const existing = await ctrStore.get(cacheKey) || {
    shown: 0,
    clicked: 0,
    ctr: 0,
    updatedAt: new Date().toISOString(),
  };

  existing.clicked++;
  existing.ctr = existing.shown > 0 ? existing.clicked / existing.shown : 0;
  existing.updatedAt = new Date().toISOString();

  await ctrStore.set(cacheKey, existing);
}

/**
 * Increment shown count for CTR calculation.
 */
export async function incrementCtrShown(
  merchantDomain: string,
  count: number = 1
): Promise<void> {
  const cacheKey = `ctr:${merchantDomain}`;
  const existing = await ctrStore.get(cacheKey) || {
    shown: 0,
    clicked: 0,
    ctr: 0,
    updatedAt: new Date().toISOString(),
  };

  existing.shown += count;
  existing.ctr = existing.shown > 0 ? existing.clicked / existing.shown : 0;
  existing.updatedAt = new Date().toISOString();

  await ctrStore.set(cacheKey, existing);
}

/**
 * Get CTR for a merchant.
 */
export async function getMerchantCtr(merchantDomain: string): Promise<{
  ctr: number;
  shown: number;
  clicked: number;
} | null> {
  const cacheKey = `ctr:${merchantDomain}`;
  const data = await ctrStore.get(cacheKey);
  if (!data) return null;
  return {
    ctr: Math.round(data.ctr * 10000) / 100, // As percentage
    shown: data.shown,
    clicked: data.clicked,
  };
}

// ─── Analytics Computation ────────────────────────────────────────────────

export async function getRecommendationAnalytics(days: number = 30): Promise<RecoAnalyticsReport> {
  const dates = dateRange(days);
  const productMap = new Map<string, {
    shown: number;
    carted: number;
    converted: number;
    revenue: number;
  }>();

  for (const date of dates) {
    // Aggregate shown counts
    const shownData = await shownStore.get(date);
    if (shownData) {
      for (const [pid, count] of Object.entries(shownData)) {
        const entry = productMap.get(pid) || { shown: 0, carted: 0, converted: 0, revenue: 0 };
        entry.shown += count;
        productMap.set(pid, entry);
      }
    }

    // Aggregate cart counts
    const cartData = await cartStore.get(date);
    if (cartData) {
      for (const [pid, count] of Object.entries(cartData)) {
        const entry = productMap.get(pid) || { shown: 0, carted: 0, converted: 0, revenue: 0 };
        entry.carted += count;
        productMap.set(pid, entry);
      }
    }

    // Aggregate converted counts
    const convertedData = await convertedStore.get(date);
    if (convertedData) {
      for (const [pid, count] of Object.entries(convertedData)) {
        const entry = productMap.get(pid) || { shown: 0, carted: 0, converted: 0, revenue: 0 };
        entry.converted += count;
        productMap.set(pid, entry);
      }
    }

    // Aggregate revenue
    const revenueData = await revenueStore.get(date);
    if (revenueData) {
      for (const [pid, rev] of Object.entries(revenueData)) {
        const entry = productMap.get(pid) || { shown: 0, carted: 0, converted: 0, revenue: 0 };
        entry.revenue += rev;
        productMap.set(pid, entry);
      }
    }
  }

  // Build per-product stats
  const allProducts: ProductRecoStats[] = [];
  let totalShown = 0;
  let totalCarted = 0;
  let totalConverted = 0;
  let totalRevenue = 0;

  for (const [productId, data] of productMap.entries()) {
    const cartRate = data.shown > 0 ? data.carted / data.shown : 0;
    const conversionRate = data.shown > 0 ? data.converted / data.shown : 0;

    allProducts.push({
      productId,
      shown: data.shown,
      carted: data.carted,
      converted: data.converted,
      revenue: Math.round(data.revenue * 100) / 100,
      cartRate: Math.round(cartRate * 10000) / 10000,
      conversionRate: Math.round(conversionRate * 10000) / 10000,
    });

    totalShown += data.shown;
    totalCarted += data.carted;
    totalConverted += data.converted;
    totalRevenue += data.revenue;
  }

  // Sort for top/worst performers
  const withConversions = allProducts
    .filter((p) => p.shown >= 3) // Minimum 3 impressions to qualify
    .sort((a, b) => b.conversionRate - a.conversionRate || b.revenue - a.revenue);

  const topPerformers = withConversions
    .filter((p) => p.converted > 0)
    .slice(0, 10);

  const worstPerformers = allProducts
    .filter((p) => p.shown >= 3 && p.converted === 0)
    .sort((a, b) => b.shown - a.shown)
    .slice(0, 10);

  const overallCartRate = totalShown > 0 ? totalCarted / totalShown : 0;
  const overallConversionRate = totalShown > 0 ? totalConverted / totalShown : 0;

  return {
    period: {
      start: dates[0],
      end: dates[dates.length - 1],
      days,
    },
    summary: {
      totalShown,
      totalCarted,
      totalConverted,
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      overallCartRate: Math.round(overallCartRate * 10000) / 10000,
      overallConversionRate: Math.round(overallConversionRate * 10000) / 10000,
    },
    topPerformers,
    worstPerformers,
    allProducts: allProducts.sort((a, b) => b.shown - a.shown),
    generatedAt: new Date().toISOString(),
  };
}
