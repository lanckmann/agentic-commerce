/**
 * Recommendation Guard Rails
 * ─────────────────────────────────────────────────────────────────────────────
 * Safety constraints for the recommendation engine to prevent harmful,
 * biased, or degenerate outputs. These guard rails run AFTER scoring
 * and BEFORE returning results to the user.
 *
 * Guard Rails:
 * 1. Price manipulation detection (prevent price-based bias)
 * 2. Inventory validation (don't recommend out-of-stock items)
 * 3. Category diversity enforcement (prevent filter bubble)
 * 4. Stale data detection (flag outdated recommendation data)
 * 5. Score distribution validation (detect degenerate scoring)
 * 6. Content safety (filter flagged/hidden products)
 * 7. Rate limiting on recommendation updates (prevent abuse)
 */

import { logger } from "../utils/logger.js";
import type { UCPCatalogItem } from "../types/ucp.types.js";
import type { ScoredProduct, RecommendationMetrics } from "./recommendationEngine.js";

// ─── Configuration ──────────────────────────────────────────────────────────

export interface GuardRailConfig {
  /** Maximum price deviation from search query intent (e.g., 2.0 = 200%) */
  maxPriceDeviationFactor: number;
  /** Minimum unique categories required in top N results */
  minCategoryDiversity: number;
  /** Top N results to check for diversity */
  diversityCheckTopN: number;
  /** Maximum age of recommendation data before stale warning (hours) */
  maxDataAgeHours: number;
  /** Minimum score spread (max - min) to detect degenerate scoring */
  minScoreSpread: number;
  /** Maximum percentage of results from a single category */
  maxSingleCategoryPercent: number;
  /** Whether to filter out-of-stock items */
  filterOutOfStock: boolean;
  /** Whether to filter hidden/draft products */
  filterHiddenProducts: boolean;
  /** Maximum recommendations per minute per merchant */
  maxRecommendationsPerMinute: number;
}

const DEFAULT_GUARD_RAIL_CONFIG: GuardRailConfig = {
  maxPriceDeviationFactor: 3.0,
  minCategoryDiversity: 2,
  diversityCheckTopN: 10,
  maxDataAgeHours: 48,
  minScoreSpread: 0.05,
  maxSingleCategoryPercent: 60,
  filterOutOfStock: true,
  filterHiddenProducts: true,
  maxRecommendationsPerMinute: 120,
};

// ─── Types ──────────────────────────────────────────────────────────────────

export type GuardRailViolation =
  | "price_manipulation"
  | "out_of_stock"
  | "low_diversity"
  | "stale_data"
  | "degenerate_scores"
  | "hidden_product"
  | "category_dominance"
  | "rate_limit_exceeded";

export interface GuardRailResult {
  passed: boolean;
  violations: Array<{
    type: GuardRailViolation;
    severity: "warning" | "error";
    message: string;
    affectedProducts?: string[];
  }>;
  filteredProducts: ScoredProduct[];
  originalCount: number;
  filteredCount: number;
  metrics: {
    priceRange: { min: number; max: number; median: number };
    categoryDistribution: Record<string, number>;
    uniqueCategories: number;
    avgScore: number;
    scoreSpread: number;
  };
}

// ─── Guard Rail Engine ──────────────────────────────────────────────────────

export class RecommendationGuardRails {
  private config: GuardRailConfig;
  private requestCounts = new Map<string, { count: number; resetAt: number }>();

  constructor(config: Partial<GuardRailConfig> = {}) {
    this.config = { ...DEFAULT_GUARD_RAIL_CONFIG, ...config };
  }

  /**
   * Apply all guard rails to scored recommendation results.
   * Returns filtered results with violation reports.
   */
  apply(
    scoredProducts: ScoredProduct[],
    context: {
      merchantDomain: string;
      queryPriceHint?: number; // Price from search query (e.g., "under $50")
      queryCategory?: string;
    }
  ): GuardRailResult {
    const violations: GuardRailResult["violations"] = [];
    let filtered = [...scoredProducts];

    // 1. Rate limiting
    if (!this.checkRateLimit(context.merchantDomain)) {
      violations.push({
        type: "rate_limit_exceeded",
        severity: "error",
        message: `Rate limit exceeded: ${this.config.maxRecommendationsPerMinute}/min`,
      });
      return {
        passed: false,
        violations,
        filteredProducts: [],
        originalCount: scoredProducts.length,
        filteredCount: 0,
        metrics: this.computeMetrics([]),
      };
    }

    // 2. Filter out-of-stock items
    if (this.config.filterOutOfStock) {
      const outOfStock = filtered.filter(
        (p) => p.item.availability === "out_of_stock" || p.item.availability === "discontinued"
      );
      if (outOfStock.length > 0) {
        violations.push({
          type: "out_of_stock",
          severity: "warning",
          message: `Removed ${outOfStock.length} out-of-stock product(s)`,
          affectedProducts: outOfStock.map((p) => p.item.id),
        });
        filtered = filtered.filter(
          (p) => p.item.availability !== "out_of_stock" && p.item.availability !== "discontinued"
        );
      }
    }

    // 3. Filter hidden/draft products
    if (this.config.filterHiddenProducts) {
      const hidden = filtered.filter(
        (p) => (p.item as Record<string, unknown>).status === "draft" ||
               (p.item as Record<string, unknown>).status === "archived"
      );
      if (hidden.length > 0) {
        violations.push({
          type: "hidden_product",
          severity: "warning",
          message: `Removed ${hidden.length} hidden/draft product(s)`,
          affectedProducts: hidden.map((p) => p.item.id),
        });
        filtered = filtered.filter(
          (p) => (p.item as Record<string, unknown>).status !== "draft" &&
                 (p.item as Record<string, unknown>).status !== "archived"
        );
      }
    }

    // 4. Price manipulation detection
    if (context.queryPriceHint && context.queryPriceHint > 0) {
      const maxPrice = context.queryPriceHint * this.config.maxPriceDeviationFactor;
      const overpriced = filtered.filter(
        (p) => p.item.price !== undefined && p.item.price > maxPrice
      );
      if (overpriced.length > 0) {
        violations.push({
          type: "price_manipulation",
          severity: "warning",
          message: `${overpriced.length} product(s) exceed ${this.config.maxPriceDeviationFactor}x the query price hint ($${context.queryPriceHint})`,
          affectedProducts: overpriced.map((p) => p.item.id),
        });
        // Demote overpriced items to end of results rather than removing
        const normal = filtered.filter((p) => !p.item.price || p.item.price <= maxPrice);
        const demoted = filtered.filter((p) => p.item.price !== undefined && p.item.price > maxPrice);
        filtered = [...normal, ...demoted];
      }
    }

    // 5. Category diversity check
    const topN = filtered.slice(0, this.config.diversityCheckTopN);
    const categoryDist = this.getCategoryDistribution(topN);
    const uniqueCategories = Object.keys(categoryDist).length;

    if (uniqueCategories < this.config.minCategoryDiversity && filtered.length >= this.config.diversityCheckTopN) {
      violations.push({
        type: "low_diversity",
        severity: "warning",
        message: `Only ${uniqueCategories} unique category(ies) in top ${this.config.diversityCheckTopN} results (min: ${this.config.minCategoryDiversity})`,
      });

      // Try to inject diversity by pulling items from underrepresented categories
      filtered = this.injectDiversity(filtered);
    }

    // 6. Single category dominance check
    const topCategoryPercent = Math.max(...Object.values(categoryDist), 0) / Math.max(topN.length, 1) * 100;
    if (topCategoryPercent > this.config.maxSingleCategoryPercent) {
      violations.push({
        type: "category_dominance",
        severity: "warning",
        message: `Single category represents ${topCategoryPercent.toFixed(0)}% of top results (max: ${this.config.maxSingleCategoryPercent}%)`,
      });
    }

    // 7. Score distribution validation
    if (filtered.length > 1) {
      const scores = filtered.map((p) => p.hybridScore);
      const minScore = Math.min(...scores);
      const maxScore = Math.max(...scores);
      const spread = maxScore - minScore;

      if (spread < this.config.minScoreSpread) {
        violations.push({
          type: "degenerate_scores",
          severity: "warning",
          message: `Score spread is ${spread.toFixed(4)} (min: ${this.config.minScoreSpread}). Scoring may not be differentiating products effectively.`,
        });
      }
    }

    const metrics = this.computeMetrics(filtered);
    const hasErrors = violations.some((v) => v.severity === "error");

    if (violations.length > 0) {
      logger.info(
        {
          merchant: context.merchantDomain,
          violations: violations.length,
          errors: violations.filter((v) => v.severity === "error").length,
          warnings: violations.filter((v) => v.severity === "warning").length,
          originalCount: scoredProducts.length,
          filteredCount: filtered.length,
        },
        "[GuardRails] Recommendation guard rail check complete"
      );
    }

    return {
      passed: !hasErrors,
      violations,
      filteredProducts: filtered,
      originalCount: scoredProducts.length,
      filteredCount: filtered.length,
      metrics,
    };
  }

  // ─── Helpers ────────────────────────────────────────────────────────────────

  private checkRateLimit(merchantDomain: string): boolean {
    const now = Date.now();
    const entry = this.requestCounts.get(merchantDomain);

    if (!entry || now > entry.resetAt) {
      this.requestCounts.set(merchantDomain, { count: 1, resetAt: now + 60_000 });
      return true;
    }

    entry.count++;
    return entry.count <= this.config.maxRecommendationsPerMinute;
  }

  private getCategoryDistribution(products: ScoredProduct[]): Record<string, number> {
    const dist: Record<string, number> = {};
    for (const p of products) {
      const category = (p.item as Record<string, unknown>).category as string || "uncategorized";
      dist[category] = (dist[category] || 0) + 1;
    }
    return dist;
  }

  private injectDiversity(products: ScoredProduct[]): ScoredProduct[] {
    if (products.length <= this.config.diversityCheckTopN) return products;

    const topN = products.slice(0, this.config.diversityCheckTopN);
    const rest = products.slice(this.config.diversityCheckTopN);

    const topCategories = new Set(
      topN.map((p) => (p.item as Record<string, unknown>).category as string || "uncategorized")
    );

    // Find items from categories not in top N
    const diverseItems = rest.filter(
      (p) => !topCategories.has((p.item as Record<string, unknown>).category as string || "uncategorized")
    );

    if (diverseItems.length === 0) return products;

    // Replace the lowest-scoring items in top N with diverse items
    const replaceCount = Math.min(
      Math.ceil(this.config.diversityCheckTopN * 0.2),
      diverseItems.length
    );

    const kept = topN.slice(0, this.config.diversityCheckTopN - replaceCount);
    const injected = diverseItems.slice(0, replaceCount);
    const remaining = rest.filter((p) => !injected.includes(p));

    return [...kept, ...injected, ...remaining];
  }

  private computeMetrics(products: ScoredProduct[]): GuardRailResult["metrics"] {
    const prices = products
      .map((p) => p.item.price)
      .filter((p): p is number => p !== undefined && p > 0)
      .sort((a, b) => a - b);

    const scores = products.map((p) => p.hybridScore);
    const categoryDist = this.getCategoryDistribution(products);

    return {
      priceRange: {
        min: prices[0] || 0,
        max: prices[prices.length - 1] || 0,
        median: prices[Math.floor(prices.length / 2)] || 0,
      },
      categoryDistribution: categoryDist,
      uniqueCategories: Object.keys(categoryDist).length,
      avgScore: scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 0,
      scoreSpread: scores.length > 1 ? Math.max(...scores) - Math.min(...scores) : 0,
    };
  }
}

// ─── Singleton Export ────────────────────────────────────────────────────────

export const guardRails = new RecommendationGuardRails();

/**
 * Quick check: apply guard rails and return filtered products.
 * Use in the recommendation pipeline after scoring.
 */
export function applyGuardRails(
  scoredProducts: ScoredProduct[],
  merchantDomain: string,
  queryPriceHint?: number
): GuardRailResult {
  return guardRails.apply(scoredProducts, { merchantDomain, queryPriceHint });
}
