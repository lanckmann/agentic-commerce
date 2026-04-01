/**
 * Recommendation Engine Service
 * ─────────────────────────────────────────────────────────────────────────────
 * Hybrid recommendation system for e-commerce product re-ranking.
 *
 * ## Algorithm Overview
 *
 * ### 1. Hybrid Scoring (for products with >= 10 shown impressions)
 *    Score = w_conv × ConversionScore + w_fresh × FreshnessScore + w_div × DiversityScore
 *
 *    - **ConversionScore**: converted / shown (exploitation of known good products)
 *    - **FreshnessScore**: exp(-λ × daysSinceFirstShown) (boost recent products)
 *    - **DiversityScore**: 1 - (shown / totalShown) (penalize over-represented products)
 *
 * ### 2. Cold Start (for products with < 10 shown impressions)
 *    Uses semantic similarity to high-converting products:
 *    - Compares tags, category, and price range
 *    - Scores based on Jaccard similarity for tags + category match + price proximity
 *
 * ### 3. Re-ranking
 *    Applies hybrid scoring to reorder search_catalog results while preserving
 *    relevance signal from the search engine.
 *
 * ### 4. Exploration/Exploitation (Epsilon-Greedy)
 *    - 80% of results: sorted by hybrid score (exploitation)
 *    - 20% of results: random selection (exploration to avoid filter bubble)
 *
 * ### 5. Quality Metrics
 *    - **NDCG@10**: Normalized Discounted Cumulative Gain (estimated from conversion data)
 *    - **Diversity**: Number of unique categories in top 10 results
 *    - **Coverage**: % of catalog products shown at least once
 *
 * Redis Data Source:
 *    analytics:reco:shown:{date}     → HASH { productId → showCount }
 *    analytics:reco:cart:{date}      → HASH { productId → cartCount }
 *    analytics:reco:converted:{date} → HASH { productId → convertedCount }
 *    analytics:reco:revenue:{date}   → HASH { productId → totalRevenue }
 */

import { logger } from "../utils/logger.js";
import { RedisStore } from "../cache/redisClient.js";
import type { UCPCatalogItem } from "../types/ucp.types.js";
import crypto from "crypto";
import {
  getProductScores,
  getLowPerformers,
  incrementCtrShown,
  type ProductScoresResult,
} from "./recommendationAnalytics.js";

// ─── Configuration ─────────────────────────────────────────────────────────

export interface RecommendationConfig {
  /** Weight for conversion rate score (default: 0.5) */
  conversionWeight: number;
  /** Weight for freshness score (default: 0.3) */
  freshnessWeight: number;
  /** Weight for diversity score (default: 0.2) */
  diversityWeight: number;
  /** Decay factor for freshness (higher = faster decay) */
  freshnessDecayLambda: number;
  /** Minimum impressions to use conversion-based scoring */
  coldStartThreshold: number;
  /** Epsilon for exploration (0.0 to 1.0) */
  explorationEpsilon: number;
  /** Number of days to aggregate data for scoring */
  aggregationDays: number;
  /** Enable feedback loop scoring (default: true) */
  enableFeedbackLoop: boolean;
  /** Boost multiplier for high-converting products (default: 1.5) */
  feedbackBoostMultiplier: number;
  /** Penalty multiplier for low performers (default: 0.5) */
  feedbackPenaltyMultiplier: number;
  /** Minimum diversity ratio for never-recommended products (default: 0.2 = 20%) */
  diversityRatio: number;
}

const DEFAULT_CONFIG: RecommendationConfig = {
  conversionWeight: 0.5,
  freshnessWeight: 0.3,
  diversityWeight: 0.2,
  freshnessDecayLambda: 0.1,
  coldStartThreshold: 10,
  explorationEpsilon: 0.2,
  aggregationDays: 30,
  enableFeedbackLoop: true,
  feedbackBoostMultiplier: 1.5,
  feedbackPenaltyMultiplier: 0.5,
  diversityRatio: 0.2, // 20% of results should be new/never-recommended products
};

// ─── Types ─────────────────────────────────────────────────────────────────

export interface ProductStats {
  productId: string;
  shown: number;
  carted: number;
  converted: number;
  revenue: number;
  firstSeenDate: string;
  category?: string;
  tags?: string[];
  price?: number;
}

export type RecommendationReason =
  | "popular_in_category"
  | "frequently_bought_together"
  | "semantic_match"
  | "new_arrival"
  | "high_conversion"
  | "cold_start_similar"
  | "diversity_pick";

export interface RecommendationExplanation {
  reason: RecommendationReason;
  humanReadable: string;
  signals: { name: string; weight: number }[];
}

export type ColdStartPhase = "full_cold_start" | "transitioning" | "data_driven";

export interface ScoredProduct {
  item: UCPCatalogItem;
  hybridScore: number;
  conversionScore: number;
  freshnessScore: number;
  diversityScore: number;
  isColdStart: boolean;
  coldStartScore?: number;
  feedbackScore?: number; // Score from feedback loop
  isNewProduct?: boolean; // Never recommended before
  isLowPerformer?: boolean; // Shown often but never converted
  explanation: RecommendationExplanation;
}

export interface RecommendationMetrics {
  /** Estimated NDCG@10 based on conversion as relevance */
  ndcg10: number;
  /** Number of unique categories in top 10 */
  diversity: number;
  /** % of catalog products shown at least once (0-100) */
  coverage: number;
  /** Total products in scoring dataset */
  totalScoredProducts: number;
  /** Products in cold start state */
  coldStartProducts: number;
  /** Timestamp of metrics calculation */
  calculatedAt: string;
}

export interface ReRankResult {
  items: UCPCatalogItem[];
  metrics: RecommendationMetrics;
  appliedExploration: boolean;
  explorationCount: number;
  abGroup: ABTestGroup;
  feedbackLoopApplied: boolean;
  diversityInjected: number; // Count of new products injected
  avgFeedbackScore: number; // Average feedback score of served recommendations
  coldStartPhase: ColdStartPhase;
  explanations: Map<string, RecommendationExplanation>; // productId → explanation
}

// ─── A/B Testing Types ─────────────────────────────────────────────────────

export type ABTestGroup = "treatment" | "control";

export interface ABTestConfig {
  /** Whether A/B testing is enabled */
  enabled: boolean;
  /** Percentage of traffic to treatment group (0-100), default 50 */
  treatmentPercentage: number;
  /** Auto-stop threshold: if control outperforms by this %, stop test */
  autoStopThreshold: number;
  /** Minimum samples before auto-stop can trigger */
  minSamplesForAutoStop: number;
}

export interface ABTestStats {
  treatment: {
    shown: number;
    carted: number;
    converted: number;
    revenue: number;
  };
  control: {
    shown: number;
    carted: number;
    converted: number;
    revenue: number;
  };
  testStartedAt: string;
  lastUpdatedAt: string;
  isAutoStopped: boolean;
  autoStopReason?: string;
}

export interface ABTestResult {
  treatment: {
    shown: number;
    converted: number;
    revenue: number;
    conversionRate: number;
    revenuePerSession: number;
  };
  control: {
    shown: number;
    converted: number;
    revenue: number;
    conversionRate: number;
    revenuePerSession: number;
  };
  lift: {
    conversionRateLift: number;
    revenueLift: number;
  };
  significance: {
    chiSquared: number;
    pValue: number;
    isSignificant: boolean;
    confidenceLevel: number;
  };
  recommendation: string;
  isAutoStopped: boolean;
  autoStopReason?: string;
  testDuration: {
    startedAt: string;
    lastUpdatedAt: string;
    daysRunning: number;
  };
}

// ─── Redis Stores ──────────────────────────────────────────────────────────

const TTL_90_DAYS = 86400 * 90;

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

const productMetaStore = new RedisStore<{
  firstSeenDate: string;
  category?: string;
  tags?: string[];
  price?: number;
}>("analytics:reco:meta", TTL_90_DAYS);

const metricsStore = new RedisStore<RecommendationMetrics>(
  "analytics:reco:metrics",
  3600 // 1 hour cache
);

const abTestStatsStore = new RedisStore<ABTestStats>(
  "analytics:reco:ab-stats",
  TTL_90_DAYS
);

const abTestConfigStore = new RedisStore<ABTestConfig & { stoppedAt?: string }>(
  "analytics:reco:ab-config",
  TTL_90_DAYS
);

// Merchant-level interaction counter for cold start phase detection
const merchantInteractionStore = new RedisStore<{ count: number; firstSeenAt: string }>(
  "analytics:reco:merchant-interactions",
  TTL_90_DAYS
);

// Cold start scores for new merchants (24h TTL)
const merchantColdStartStore = new RedisStore<Record<string, number>>(
  "analytics:reco:cold-start-scores",
  86400 // 24 hours
);

const MERCHANT_COLD_START_THRESHOLD = 10;
const MERCHANT_TRANSITION_THRESHOLD = 50;

const DEFAULT_AB_CONFIG: ABTestConfig = {
  enabled: true,
  treatmentPercentage: 50,
  autoStopThreshold: 20, // Stop if control outperforms by >20%
  minSamplesForAutoStop: 100,
};

// ─── Helpers ───────────────────────────────────────────────────────────────

function dateRange(days: number): string[] {
  const dates: string[] = [];
  const now = Date.now();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now - i * 86400000);
    dates.push(d.toISOString().slice(0, 10));
  }
  return dates;
}

function daysBetween(dateStr: string, now: Date): number {
  const date = new Date(dateStr);
  const diffMs = now.getTime() - date.getTime();
  return Math.max(0, Math.floor(diffMs / 86400000));
}

function jaccardSimilarity(set1: string[], set2: string[]): number {
  if (set1.length === 0 && set2.length === 0) return 0;
  const s1 = new Set(set1.map((s) => s.toLowerCase()));
  const s2 = new Set(set2.map((s) => s.toLowerCase()));
  const intersection = [...s1].filter((x) => s2.has(x)).length;
  const union = new Set([...s1, ...s2]).size;
  return union > 0 ? intersection / union : 0;
}

function priceSimilarity(price1: number, price2: number): number {
  if (price1 <= 0 || price2 <= 0) return 0;
  const ratio = Math.min(price1, price2) / Math.max(price1, price2);
  return ratio; // 0 to 1, higher means more similar
}

function shuffleArray<T>(array: T[]): T[] {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// ─── Main Engine Class ─────────────────────────────────────────────────────

export class RecommendationEngine {
  private config: RecommendationConfig;
  private statsCache: Map<string, ProductStats> = new Map();
  private statsCacheExpiry: number = 0;
  private totalShown: number = 0;
  private feedbackScoresCache: ProductScoresResult | null = null;
  private feedbackScoresCacheExpiry: number = 0;
  private lowPerformersCache: Set<string> = new Set();

  constructor(config: Partial<RecommendationConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  /**
   * Load feedback loop scores for a merchant.
   */
  async loadFeedbackScores(merchantDomain: string): Promise<ProductScoresResult> {
    const now = Date.now();
    
    // Use cache if still valid (5 minute TTL)
    if (this.feedbackScoresCache && now < this.feedbackScoresCacheExpiry) {
      return this.feedbackScoresCache;
    }

    const scores = await getProductScores(merchantDomain);
    this.feedbackScoresCache = scores;
    this.feedbackScoresCacheExpiry = now + 5 * 60 * 1000;

    // Also load low performers
    this.lowPerformersCache = await getLowPerformers(merchantDomain);

    logger.debug(
      {
        merchant: merchantDomain,
        scoredProducts: scores.scores.size,
        lowPerformers: this.lowPerformersCache.size,
        fromCache: scores.metadata.fromCache,
      },
      "[RecoEngine] Loaded feedback scores"
    );

    return scores;
  }

  /**
   * Apply feedback loop scoring to a product.
   * - Boosts products with good conversion scores
   * - Penalizes products shown often but never converted
   */
  applyFeedbackScore(
    item: UCPCatalogItem,
    feedbackScores: Map<string, number>,
    avgScore: number
  ): { feedbackMultiplier: number; feedbackScore: number; isLowPerformer: boolean; isNewProduct: boolean } {
    const productId = item.item_id;
    const feedbackScore = feedbackScores.get(productId);
    const isLowPerformer = this.lowPerformersCache.has(productId);
    const isNewProduct = feedbackScore === undefined;

    if (isNewProduct) {
      // New product: neutral multiplier, but flag for diversity injection
      return {
        feedbackMultiplier: 1.0,
        feedbackScore: avgScore, // Assume average
        isLowPerformer: false,
        isNewProduct: true,
      };
    }

    if (isLowPerformer) {
      // Low performer: apply penalty
      return {
        feedbackMultiplier: this.config.feedbackPenaltyMultiplier,
        feedbackScore,
        isLowPerformer: true,
        isNewProduct: false,
      };
    }

    // Good performer: boost based on score relative to average
    if (feedbackScore > avgScore * 1.5) {
      return {
        feedbackMultiplier: this.config.feedbackBoostMultiplier,
        feedbackScore,
        isLowPerformer: false,
        isNewProduct: false,
      };
    }

    // Average performer: no adjustment
    return {
      feedbackMultiplier: 1.0,
      feedbackScore,
      isLowPerformer: false,
      isNewProduct: false,
    };
  }

  /**
   * Inject diversity by ensuring minimum % of never-recommended products.
   */
  injectDiversity(
    scoredProducts: ScoredProduct[],
    targetRatio: number
  ): { items: ScoredProduct[]; injectedCount: number } {
    const totalCount = scoredProducts.length;
    const targetNewCount = Math.ceil(totalCount * targetRatio);

    // Separate new and existing products
    const newProducts = scoredProducts.filter((p) => p.isNewProduct);
    const existingProducts = scoredProducts.filter((p) => !p.isNewProduct);

    // Sort each group by score
    newProducts.sort((a, b) => b.hybridScore - a.hybridScore);
    existingProducts.sort((a, b) => b.hybridScore - a.hybridScore);

    // Calculate how many new products to inject
    const currentNewCount = Math.min(newProducts.length, targetNewCount);
    const existingCount = totalCount - currentNewCount;

    // Take top existing products
    const selectedExisting = existingProducts.slice(0, existingCount);
    // Take top new products
    const selectedNew = newProducts.slice(0, currentNewCount);

    // Merge and sort by score
    const merged = [...selectedExisting, ...selectedNew];
    merged.sort((a, b) => b.hybridScore - a.hybridScore);

    return {
      items: merged,
      injectedCount: currentNewCount,
    };
  }

  /**
   * Get the cold start phase for a merchant based on interaction count.
   */
  async getMerchantColdStartPhase(merchantDomain?: string): Promise<ColdStartPhase> {
    if (!merchantDomain) return "data_driven";

    const data = await merchantInteractionStore.get(merchantDomain);
    const count = data?.count ?? 0;

    if (count < MERCHANT_COLD_START_THRESHOLD) return "full_cold_start";
    if (count < MERCHANT_TRANSITION_THRESHOLD) return "transitioning";
    return "data_driven";
  }

  /**
   * Increment merchant interaction count.
   */
  async recordMerchantInteraction(merchantDomain: string): Promise<void> {
    const data = await merchantInteractionStore.get(merchantDomain);
    await merchantInteractionStore.set(merchantDomain, {
      count: (data?.count ?? 0) + 1,
      firstSeenAt: data?.firstSeenAt ?? new Date().toISOString(),
    });
  }

  /**
   * Score products using merchant-level cold start (no interaction data).
   * Sorts by newest first with category diversity.
   */
  private scoreMerchantColdStart(items: UCPCatalogItem[]): ScoredProduct[] {
    // Group by category to ensure diversity
    const categoryGroups = new Map<string, UCPCatalogItem[]>();
    for (const item of items) {
      const cat = item.category || "uncategorized";
      const group = categoryGroups.get(cat) || [];
      group.push(item);
      categoryGroups.set(cat, group);
    }

    // Round-robin across categories for diversity
    const diverseOrder: UCPCatalogItem[] = [];
    const iterators = [...categoryGroups.values()].map((g) => ({ items: g, index: 0 }));
    let remaining = items.length;
    while (remaining > 0) {
      for (const it of iterators) {
        if (it.index < it.items.length) {
          diverseOrder.push(it.items[it.index]);
          it.index++;
          remaining--;
        }
      }
    }

    return diverseOrder.map((item, index) => {
      const score = 1 - index / Math.max(diverseOrder.length, 1);
      return {
        item,
        hybridScore: score,
        conversionScore: 0,
        freshnessScore: 1,
        diversityScore: 1,
        isColdStart: true,
        coldStartScore: score,
        explanation: {
          reason: "new_arrival" as RecommendationReason,
          humanReadable: "Recommended based on product category and recency (new merchant)",
          signals: [
            { name: "category_diversity", weight: 0.5 },
            { name: "recency", weight: 0.5 },
          ],
        },
      };
    });
  }

  /**
   * Load aggregated product stats from Redis for scoring.
   */
  async loadProductStats(): Promise<Map<string, ProductStats>> {
    const now = Date.now();
    
    // Use cache if still valid (5 minute TTL)
    if (this.statsCache.size > 0 && now < this.statsCacheExpiry) {
      return this.statsCache;
    }

    const dates = dateRange(this.config.aggregationDays);
    const productMap = new Map<string, ProductStats>();
    let totalShown = 0;

    for (const date of dates) {
      // Aggregate shown counts
      const shownData = await shownStore.get(date);
      if (shownData) {
        for (const [pid, count] of Object.entries(shownData)) {
          const entry = productMap.get(pid) || {
            productId: pid,
            shown: 0,
            carted: 0,
            converted: 0,
            revenue: 0,
            firstSeenDate: date,
          };
          entry.shown += count;
          totalShown += count;
          // Track earliest date seen
          if (date < entry.firstSeenDate) {
            entry.firstSeenDate = date;
          }
          productMap.set(pid, entry);
        }
      }

      // Aggregate cart counts
      const cartData = await cartStore.get(date);
      if (cartData) {
        for (const [pid, count] of Object.entries(cartData)) {
          const entry = productMap.get(pid) || {
            productId: pid,
            shown: 0,
            carted: 0,
            converted: 0,
            revenue: 0,
            firstSeenDate: date,
          };
          entry.carted += count;
          productMap.set(pid, entry);
        }
      }

      // Aggregate converted counts
      const convertedData = await convertedStore.get(date);
      if (convertedData) {
        for (const [pid, count] of Object.entries(convertedData)) {
          const entry = productMap.get(pid) || {
            productId: pid,
            shown: 0,
            carted: 0,
            converted: 0,
            revenue: 0,
            firstSeenDate: date,
          };
          entry.converted += count;
          productMap.set(pid, entry);
        }
      }

      // Aggregate revenue
      const revenueData = await revenueStore.get(date);
      if (revenueData) {
        for (const [pid, rev] of Object.entries(revenueData)) {
          const entry = productMap.get(pid);
          if (entry) {
            entry.revenue += rev;
          }
        }
      }
    }

    // Load product metadata (tags, category, price)
    for (const [pid, stats] of productMap.entries()) {
      const meta = await productMetaStore.get(pid);
      if (meta) {
        stats.category = meta.category;
        stats.tags = meta.tags;
        stats.price = meta.price;
      }
    }

    this.statsCache = productMap;
    this.totalShown = totalShown;
    this.statsCacheExpiry = now + 5 * 60 * 1000; // 5 minute cache

    logger.debug(
      { productCount: productMap.size, totalShown },
      "[RecoEngine] Loaded product stats"
    );

    return productMap;
  }

  /**
   * Calculate conversion score (converted / shown).
   * Applies Laplace smoothing to handle low counts.
   */
  private calcConversionScore(stats: ProductStats): number {
    // Laplace smoothing: (converted + 1) / (shown + 2)
    return (stats.converted + 1) / (stats.shown + 2);
  }

  /**
   * Calculate freshness score using exponential decay.
   * Newer products get higher scores.
   */
  private calcFreshnessScore(stats: ProductStats, now: Date): number {
    const age = daysBetween(stats.firstSeenDate, now);
    return Math.exp(-this.config.freshnessDecayLambda * age);
  }

  /**
   * Calculate diversity score (inverse of over-representation).
   * Penalizes products that dominate impressions.
   */
  private calcDiversityScore(stats: ProductStats): number {
    if (this.totalShown === 0) return 1;
    const representation = stats.shown / this.totalShown;
    return 1 - representation;
  }

  /**
   * Calculate cold start score based on semantic similarity to top converters.
   */
  private calcColdStartScore(
    item: UCPCatalogItem,
    topConverters: ProductStats[]
  ): number {
    if (topConverters.length === 0) return 0.5; // Neutral score

    const itemTags = this.extractTags(item);
    const itemCategory = item.category || "";
    const itemPrice = item.price?.value || 0;

    let totalSimilarity = 0;
    let count = 0;

    for (const converter of topConverters) {
      let similarity = 0;

      // Tag similarity (Jaccard)
      if (converter.tags && converter.tags.length > 0) {
        similarity += 0.4 * jaccardSimilarity(itemTags, converter.tags);
      }

      // Category match
      if (converter.category && itemCategory) {
        similarity += converter.category.toLowerCase() === itemCategory.toLowerCase() ? 0.4 : 0;
      }

      // Price proximity
      if (converter.price && itemPrice > 0) {
        similarity += 0.2 * priceSimilarity(itemPrice, converter.price);
      }

      totalSimilarity += similarity;
      count++;
    }

    return count > 0 ? totalSimilarity / count : 0.5;
  }

  /**
   * Extract tags from UCPCatalogItem.
   */
  private extractTags(item: UCPCatalogItem): string[] {
    const tags: string[] = [];
    if (item.category) tags.push(item.category);
    if (item.brand) tags.push(item.brand);
    if (item.material) tags.push(...item.material);
    // Extract keywords from title
    const titleWords = item.title
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 3);
    tags.push(...titleWords.slice(0, 5));
    return tags;
  }

  /**
   * Calculate hybrid score for a product.
   */
  private calcHybridScore(
    convScore: number,
    freshScore: number,
    divScore: number
  ): number {
    return (
      this.config.conversionWeight * convScore +
      this.config.freshnessWeight * freshScore +
      this.config.diversityWeight * divScore
    );
  }

  /**
   * Score a single product item.
   */
  async scoreProduct(
    item: UCPCatalogItem,
    statsMap: Map<string, ProductStats>,
    topConverters: ProductStats[],
    now: Date
  ): Promise<ScoredProduct> {
    const stats = statsMap.get(item.item_id);
    const isColdStart = !stats || stats.shown < this.config.coldStartThreshold;

    if (isColdStart) {
      // Cold start: use semantic similarity
      const coldStartScore = this.calcColdStartScore(item, topConverters);
      const hasTopConverters = topConverters.length > 0;
      return {
        item,
        hybridScore: coldStartScore,
        conversionScore: 0,
        freshnessScore: 1,
        diversityScore: 1,
        isColdStart: true,
        coldStartScore,
        explanation: {
          reason: hasTopConverters ? "cold_start_similar" : "new_arrival",
          humanReadable: hasTopConverters
            ? "This product is similar to items that perform well with other customers"
            : "This is a recently added product worth exploring",
          signals: [
            ...(hasTopConverters ? [{ name: "semantic_similarity", weight: coldStartScore }] : []),
            { name: "freshness", weight: 1.0 },
            { name: "diversity", weight: 1.0 },
          ],
        },
      };
    }

    // Standard hybrid scoring
    const conversionScore = this.calcConversionScore(stats);
    const freshnessScore = this.calcFreshnessScore(stats, now);
    const diversityScore = this.calcDiversityScore(stats);
    const hybridScore = this.calcHybridScore(
      conversionScore,
      freshnessScore,
      diversityScore
    );

    // Determine primary reason based on dominant signal
    const signals = [
      { name: "conversion_rate", weight: this.config.conversionWeight * conversionScore },
      { name: "freshness", weight: this.config.freshnessWeight * freshnessScore },
      { name: "diversity", weight: this.config.diversityWeight * diversityScore },
    ];
    const dominantSignal = signals.reduce((a, b) => (a.weight > b.weight ? a : b));

    let reason: RecommendationReason;
    let humanReadable: string;
    if (dominantSignal.name === "conversion_rate" && conversionScore > 0.1) {
      reason = "high_conversion";
      humanReadable = "This product has a strong purchase rate among shoppers";
    } else if (dominantSignal.name === "freshness") {
      reason = "new_arrival";
      humanReadable = "This product was recently added and is trending";
    } else {
      reason = "popular_in_category";
      humanReadable = "This product is popular in its category";
    }

    return {
      item,
      hybridScore,
      conversionScore,
      freshnessScore,
      diversityScore,
      isColdStart: false,
      explanation: { reason, humanReadable, signals },
    };
  }

  /**
   * Apply epsilon-greedy exploration/exploitation.
   * Returns items with 80% by score, 20% random.
   */
  private applyEpsilonGreedy(scoredProducts: ScoredProduct[]): {
    items: ScoredProduct[];
    explorationCount: number;
  } {
    // Always sort by hybrid score first
    const sorted = [...scoredProducts].sort(
      (a, b) => b.hybridScore - a.hybridScore
    );

    // No exploration for small sets or when epsilon is 0
    if (scoredProducts.length <= 2 || this.config.explorationEpsilon === 0) {
      return { items: sorted, explorationCount: 0 };
    }

    const epsilon = this.config.explorationEpsilon;

    const explorationCount = Math.max(
      1,
      Math.floor(scoredProducts.length * epsilon)
    );
    const exploitationCount = scoredProducts.length - explorationCount;

    // Take top items for exploitation
    const exploited = sorted.slice(0, exploitationCount);

    // Randomly select from remaining for exploration
    const remaining = sorted.slice(exploitationCount);
    const explored = shuffleArray(remaining).slice(0, explorationCount);

    // Merge: exploited first, then explored
    const result = [...exploited, ...explored];

    return { items: result, explorationCount };
  }

  /**
   * Calculate NDCG@10 (Normalized Discounted Cumulative Gain).
   * Uses conversion as the relevance signal.
   */
  private calcNDCG10(scoredProducts: ScoredProduct[]): number {
    const k = Math.min(10, scoredProducts.length);
    if (k === 0) return 0;

    // DCG: sum of (2^rel - 1) / log2(i + 2) for i in 0..k-1
    let dcg = 0;
    for (let i = 0; i < k; i++) {
      const relevance = scoredProducts[i].conversionScore;
      dcg += (Math.pow(2, relevance) - 1) / Math.log2(i + 2);
    }

    // Ideal DCG: sort by actual conversion and compute
    const ideal = [...scoredProducts]
      .sort((a, b) => b.conversionScore - a.conversionScore)
      .slice(0, k);

    let idcg = 0;
    for (let i = 0; i < ideal.length; i++) {
      const relevance = ideal[i].conversionScore;
      idcg += (Math.pow(2, relevance) - 1) / Math.log2(i + 2);
    }

    return idcg > 0 ? dcg / idcg : 0;
  }

  /**
   * Calculate diversity (unique categories in top 10).
   */
  private calcDiversity(items: UCPCatalogItem[]): number {
    const top10 = items.slice(0, 10);
    const categories = new Set<string>();
    for (const item of top10) {
      if (item.category) {
        categories.add(item.category.toLowerCase());
      }
    }
    return categories.size;
  }

  /**
   * Calculate coverage (% of products shown at least once).
   */
  private async calcCoverage(
    statsMap: Map<string, ProductStats>,
    totalCatalogSize?: number
  ): Promise<number> {
    const shownProducts = [...statsMap.values()].filter((s) => s.shown > 0).length;
    const catalogSize = totalCatalogSize || Math.max(shownProducts * 2, 100);
    return (shownProducts / catalogSize) * 100;
  }

  /**
   * Re-rank search results using hybrid scoring with epsilon-greedy exploration.
   * Supports A/B testing when sessionId is provided.
   * Now includes feedback loop scoring and diversity injection.
   * 
   * @param items - Products to re-rank
   * @param sessionId - Session ID for A/B test group assignment (deterministic hash)
   * @param totalCatalogSize - Optional catalog size for coverage calculation
   * @param merchantDomain - Merchant domain for feedback loop scoring
   */
  async reRankResults(
    items: UCPCatalogItem[],
    sessionId?: string,
    totalCatalogSize?: number,
    merchantDomain?: string
  ): Promise<ReRankResult> {
    // Determine A/B test group and merchant cold start phase
    const abGroup = await this.getABTestGroup(sessionId);
    const coldStartPhase = await this.getMerchantColdStartPhase(merchantDomain);

    if (items.length === 0) {
      return {
        items: [],
        metrics: {
          ndcg10: 0,
          diversity: 0,
          coverage: 0,
          totalScoredProducts: 0,
          coldStartProducts: 0,
          calculatedAt: new Date().toISOString(),
        },
        appliedExploration: false,
        explorationCount: 0,
        abGroup,
        feedbackLoopApplied: false,
        diversityInjected: 0,
        avgFeedbackScore: 0,
        coldStartPhase,
        explanations: new Map(),
      };
    }

    // Record merchant interaction
    if (merchantDomain) {
      this.recordMerchantInteraction(merchantDomain).catch(() => { /* non-critical */ });
    }

    const startTime = Date.now();

    // FULL COLD START: no data at all for this merchant
    if (coldStartPhase === "full_cold_start") {
      const coldStartProducts = this.scoreMerchantColdStart(items);
      const explanations = new Map<string, RecommendationExplanation>();
      for (const sp of coldStartProducts) {
        explanations.set(sp.item.item_id, sp.explanation);
      }

      // Cache cold start scores in Redis (24h TTL)
      if (merchantDomain) {
        const scores: Record<string, number> = {};
        for (const sp of coldStartProducts) {
          scores[sp.item.item_id] = sp.hybridScore;
        }
        merchantColdStartStore.set(merchantDomain, scores).catch(() => {});
      }

      const diversity = this.calcDiversity(coldStartProducts.map((s) => s.item));

      logger.info(
        {
          inputItems: items.length,
          coldStartPhase,
          merchantDomain,
          elapsed: Date.now() - startTime,
        },
        "[RecoEngine] Merchant full cold start - using metadata-based ranking"
      );

      return {
        items: coldStartProducts.map((s) => s.item),
        metrics: {
          ndcg10: 0,
          diversity,
          coverage: 0,
          totalScoredProducts: items.length,
          coldStartProducts: items.length,
          calculatedAt: new Date().toISOString(),
        },
        appliedExploration: false,
        explorationCount: 0,
        abGroup,
        feedbackLoopApplied: false,
        diversityInjected: 0,
        avgFeedbackScore: 0,
        coldStartPhase,
        explanations,
      };
    }

    const statsMap = await this.loadProductStats();
    const now = new Date();

    // Load feedback scores if merchant domain provided and feedback loop enabled
    let feedbackScores: Map<string, number> | null = null;
    let avgFeedbackScore = 0;
    if (this.config.enableFeedbackLoop && merchantDomain) {
      const feedbackResult = await this.loadFeedbackScores(merchantDomain);
      feedbackScores = feedbackResult.scores;
      avgFeedbackScore = feedbackResult.metadata.avgScore;
    }

    // For CONTROL group: return items in original order (search relevance)
    if (abGroup === "control") {
      const metrics: RecommendationMetrics = {
        ndcg10: 0,
        diversity: this.calcDiversity(items),
        coverage: await this.calcCoverage(statsMap, totalCatalogSize),
        totalScoredProducts: items.length,
        coldStartProducts: 0,
        calculatedAt: new Date().toISOString(),
      };

      logger.info(
        {
          inputItems: items.length,
          abGroup,
          elapsed: Date.now() - startTime,
        },
        "[RecoEngine] Control group - returning original order"
      );

      return {
        items,
        metrics,
        appliedExploration: false,
        explorationCount: 0,
        abGroup,
        feedbackLoopApplied: false,
        diversityInjected: 0,
        avgFeedbackScore: 0,
        coldStartPhase,
        explanations: new Map(),
      };
    }

    // TREATMENT group: apply hybrid re-ranking with feedback loop
    // Get top converters for cold start scoring
    const topConverters = [...statsMap.values()]
      .filter((s) => s.shown >= this.config.coldStartThreshold && s.converted > 0)
      .sort((a, b) => {
        const rateA = a.converted / a.shown;
        const rateB = b.converted / b.shown;
        return rateB - rateA;
      })
      .slice(0, 10);

    // Score all products with feedback loop integration
    const scoredProducts: ScoredProduct[] = [];
    let coldStartCount = 0;
    let totalFeedbackScore = 0;
    let feedbackScoredCount = 0;

    // Load cached cold start scores for transitioning phase
    let coldStartScores: Record<string, number> | null = null;
    if (coldStartPhase === "transitioning" && merchantDomain) {
      coldStartScores = await merchantColdStartStore.get(merchantDomain);
    }

    for (const item of items) {
      const scored = await this.scoreProduct(item, statsMap, topConverters, now);

      // Apply feedback loop scoring if available
      if (feedbackScores) {
        const feedback = this.applyFeedbackScore(item, feedbackScores, avgFeedbackScore);
        scored.feedbackScore = feedback.feedbackScore;
        scored.isNewProduct = feedback.isNewProduct;
        scored.isLowPerformer = feedback.isLowPerformer;

        // Apply feedback multiplier to hybrid score
        scored.hybridScore *= feedback.feedbackMultiplier;

        // Update explanation if feedback boosted
        if (feedback.feedbackMultiplier > 1.0) {
          scored.explanation = {
            reason: "popular_in_category",
            humanReadable: "This product is popular among customers who bought similar items",
            signals: [
              ...scored.explanation.signals,
              { name: "feedback_boost", weight: feedback.feedbackMultiplier },
            ],
          };
        }

        totalFeedbackScore += feedback.feedbackScore;
        feedbackScoredCount++;
      }

      // Transitioning phase: blend cold start (70%) + data-driven (30%)
      if (coldStartPhase === "transitioning" && coldStartScores) {
        const csScore = coldStartScores[item.item_id] ?? 0.5;
        scored.hybridScore = 0.7 * csScore + 0.3 * scored.hybridScore;
      }

      scoredProducts.push(scored);
      if (scored.isColdStart) coldStartCount++;
    }

    // Apply diversity injection (20% new products)
    let diversityInjected = 0;
    let finalProducts = scoredProducts;
    
    if (this.config.enableFeedbackLoop && feedbackScores) {
      const diversityResult = this.injectDiversity(scoredProducts, this.config.diversityRatio);
      finalProducts = diversityResult.items;
      diversityInjected = diversityResult.injectedCount;
    }

    // Apply epsilon-greedy exploration
    const { items: reranked, explorationCount } = this.applyEpsilonGreedy(finalProducts);

    // Calculate metrics
    const ndcg10 = this.calcNDCG10(reranked);
    const diversity = this.calcDiversity(reranked.map((s) => s.item));
    const coverage = await this.calcCoverage(statsMap, totalCatalogSize);
    const servedAvgFeedbackScore = feedbackScoredCount > 0 
      ? Math.round((totalFeedbackScore / feedbackScoredCount) * 1000) / 1000 
      : 0;

    const metrics: RecommendationMetrics = {
      ndcg10: Math.round(ndcg10 * 10000) / 10000,
      diversity,
      coverage: Math.round(coverage * 100) / 100,
      totalScoredProducts: scoredProducts.length,
      coldStartProducts: coldStartCount,
      calculatedAt: new Date().toISOString(),
    };

    // Cache metrics
    await metricsStore.set("latest", metrics);

    // Track CTR shown count for merchant
    if (merchantDomain) {
      await incrementCtrShown(merchantDomain, reranked.length);
    }

    // Record OpenTelemetry metrics for observability
    try {
      const { metrics: otelMetrics } = await import("../lib/metrics.js");
      if (merchantDomain) {
        otelMetrics.recordRecoShown(merchantDomain, reranked.length);
        if (servedAvgFeedbackScore > 0) {
          otelMetrics.recordRecoFeedbackScore(merchantDomain, servedAvgFeedbackScore);
        }
        if (diversityInjected > 0) {
          otelMetrics.recordRecoDiversityInjected(merchantDomain, diversityInjected);
        }
      }
    } catch {
      // Metrics may not be available in all environments
    }

    // Build explanations map
    const explanations = new Map<string, RecommendationExplanation>();
    for (const sp of reranked) {
      explanations.set(sp.item.item_id, sp.explanation);
    }

    const elapsed = Date.now() - startTime;
    logger.info(
      {
        inputItems: items.length,
        coldStart: coldStartCount,
        coldStartPhase,
        explorationCount,
        diversityInjected,
        avgFeedbackScore: servedAvgFeedbackScore,
        ndcg10: metrics.ndcg10,
        diversity: metrics.diversity,
        abGroup,
        feedbackLoopApplied: !!feedbackScores,
        elapsed,
      },
      "[RecoEngine] Re-ranked results with feedback loop (treatment group)"
    );

    return {
      items: reranked.map((s) => s.item),
      metrics,
      appliedExploration: explorationCount > 0,
      explorationCount,
      abGroup,
      feedbackLoopApplied: !!feedbackScores,
      diversityInjected,
      avgFeedbackScore: servedAvgFeedbackScore,
      coldStartPhase,
      explanations,
    };
  }

  /**
   * Determine A/B test group for a session using deterministic hash.
   * Same sessionId always returns the same group.
   */
  async getABTestGroup(sessionId?: string): Promise<ABTestGroup> {
    if (!sessionId) {
      // No session: default to treatment (recommendation engine active)
      return "treatment";
    }

    const config = await getABTestConfig();
    
    // If A/B testing disabled or auto-stopped, default to treatment
    if (!config.enabled) {
      return "treatment";
    }

    // Check if test was auto-stopped
    const stats = await abTestStatsStore.get("current");
    if (stats?.isAutoStopped) {
      // If control won, return control; otherwise treatment
      return stats.autoStopReason?.includes("control") ? "control" : "treatment";
    }

    // Deterministic hash-based assignment
    const hash = crypto.createHash("md5").update(sessionId).digest("hex");
    const hashValue = parseInt(hash.substring(0, 8), 16);
    const percentage = (hashValue / 0xffffffff) * 100;

    return percentage < config.treatmentPercentage ? "treatment" : "control";
  }

  /**
   * Store product metadata for cold start scoring.
   */
  async storeProductMeta(
    productId: string,
    category?: string,
    tags?: string[],
    price?: number
  ): Promise<void> {
    const existing = await productMetaStore.get(productId);
    await productMetaStore.set(productId, {
      firstSeenDate: existing?.firstSeenDate || new Date().toISOString().slice(0, 10),
      category,
      tags,
      price,
    });
  }

  /**
   * Get cached recommendation metrics.
   */
  async getMetrics(): Promise<RecommendationMetrics | null> {
    return metricsStore.get("latest");
  }

  /**
   * Clear stats cache (for testing or manual refresh).
   */
  clearCache(): void {
    this.statsCache.clear();
    this.statsCacheExpiry = 0;
    this.totalShown = 0;
  }
}

// ─── Singleton Instance ────────────────────────────────────────────────────

let engineInstance: RecommendationEngine | null = null;

export function getRecommendationEngine(
  config?: Partial<RecommendationConfig>
): RecommendationEngine {
  if (!engineInstance) {
    engineInstance = new RecommendationEngine(config);
  }
  return engineInstance;
}

export function resetRecommendationEngine(): void {
  engineInstance = null;
}

// ─── A/B Testing Functions ─────────────────────────────────────────────────

/**
 * Get current A/B test configuration.
 */
export async function getABTestConfig(): Promise<ABTestConfig> {
  const stored = await abTestConfigStore.get("config");
  return stored ? { ...DEFAULT_AB_CONFIG, ...stored } : DEFAULT_AB_CONFIG;
}

/**
 * Update A/B test configuration.
 */
export async function setABTestConfig(config: Partial<ABTestConfig>): Promise<ABTestConfig> {
  const current = await getABTestConfig();
  const updated = { ...current, ...config };
  await abTestConfigStore.set("config", updated);
  logger.info({ config: updated }, "[RecoEngine] A/B test config updated");
  return updated;
}

/**
 * Get current A/B test statistics.
 */
export async function getABTestStats(): Promise<ABTestStats> {
  const stored = await abTestStatsStore.get("current");
  if (stored) return stored;

  const defaultStats: ABTestStats = {
    treatment: { shown: 0, carted: 0, converted: 0, revenue: 0 },
    control: { shown: 0, carted: 0, converted: 0, revenue: 0 },
    testStartedAt: new Date().toISOString(),
    lastUpdatedAt: new Date().toISOString(),
    isAutoStopped: false,
  };
  return defaultStats;
}

/**
 * Record an A/B test event (shown, cart, or conversion).
 */
export async function recordABTestEvent(
  group: ABTestGroup,
  eventType: "shown" | "carted" | "converted",
  revenue?: number
): Promise<void> {
  const stats = await getABTestStats();
  const groupStats = stats[group];

  switch (eventType) {
    case "shown":
      groupStats.shown++;
      break;
    case "carted":
      groupStats.carted++;
      break;
    case "converted":
      groupStats.converted++;
      if (revenue) groupStats.revenue += revenue;
      break;
  }

  stats.lastUpdatedAt = new Date().toISOString();
  await abTestStatsStore.set("current", stats);

  // Record to Prometheus metrics
  try {
    const { metrics } = await import("../lib/metrics.js");
    switch (eventType) {
      case "shown":
        metrics.recordABTestShown(group);
        break;
      case "carted":
        metrics.recordABTestCarted(group);
        break;
      case "converted":
        metrics.recordABTestConverted(group, revenue || 0);
        break;
    }
  } catch {
    // Metrics may not be available in all environments
  }

  // Check for auto-stop condition
  await checkAutoStop(stats);
}

/**
 * Check if the test should be auto-stopped.
 * Triggers if control outperforms treatment by > threshold.
 */
async function checkAutoStop(stats: ABTestStats): Promise<void> {
  if (stats.isAutoStopped) return;

  const config = await getABTestConfig();
  const minSamples = config.minSamplesForAutoStop;

  // Need minimum samples in both groups
  if (stats.treatment.shown < minSamples || stats.control.shown < minSamples) {
    return;
  }

  const treatmentRate = stats.treatment.shown > 0
    ? stats.treatment.converted / stats.treatment.shown
    : 0;
  const controlRate = stats.control.shown > 0
    ? stats.control.converted / stats.control.shown
    : 0;

  // Check if control outperforms treatment by threshold
  if (controlRate > 0 && treatmentRate > 0) {
    const controlLift = ((controlRate - treatmentRate) / treatmentRate) * 100;

    if (controlLift > config.autoStopThreshold) {
      stats.isAutoStopped = true;
      stats.autoStopReason = `Auto-stopped: control outperforms treatment by ${controlLift.toFixed(1)}% (threshold: ${config.autoStopThreshold}%)`;
      await abTestStatsStore.set("current", stats);

      logger.warn(
        {
          controlRate: (controlRate * 100).toFixed(2),
          treatmentRate: (treatmentRate * 100).toFixed(2),
          lift: controlLift.toFixed(2),
        },
        "[RecoEngine] A/B test auto-stopped - control wins"
      );
    }
  }
}

/**
 * Calculate chi-squared statistic for A/B test significance.
 */
function calculateChiSquared(
  treatmentConverted: number,
  treatmentTotal: number,
  controlConverted: number,
  controlTotal: number
): { chiSquared: number; pValue: number } {
  const treatmentNotConverted = treatmentTotal - treatmentConverted;
  const controlNotConverted = controlTotal - controlConverted;
  const totalConverted = treatmentConverted + controlConverted;
  const totalNotConverted = treatmentNotConverted + controlNotConverted;
  const grandTotal = treatmentTotal + controlTotal;

  if (grandTotal === 0 || totalConverted === 0 || totalNotConverted === 0) {
    return { chiSquared: 0, pValue: 1 };
  }

  // Expected values
  const expectedTreatmentConverted = (treatmentTotal * totalConverted) / grandTotal;
  const expectedTreatmentNotConverted = (treatmentTotal * totalNotConverted) / grandTotal;
  const expectedControlConverted = (controlTotal * totalConverted) / grandTotal;
  const expectedControlNotConverted = (controlTotal * totalNotConverted) / grandTotal;

  // Chi-squared calculation
  const chiSquared =
    Math.pow(treatmentConverted - expectedTreatmentConverted, 2) / expectedTreatmentConverted +
    Math.pow(treatmentNotConverted - expectedTreatmentNotConverted, 2) / expectedTreatmentNotConverted +
    Math.pow(controlConverted - expectedControlConverted, 2) / expectedControlConverted +
    Math.pow(controlNotConverted - expectedControlNotConverted, 2) / expectedControlNotConverted;

  // Approximate p-value from chi-squared (1 degree of freedom)
  // Using simplified approximation for p-value
  const pValue = Math.exp(-chiSquared / 2);

  return { chiSquared, pValue };
}

/**
 * Get comprehensive A/B test results with statistical significance.
 */
export async function getABTestResults(): Promise<ABTestResult> {
  const stats = await getABTestStats();

  const treatmentRate = stats.treatment.shown > 0
    ? stats.treatment.converted / stats.treatment.shown
    : 0;
  const controlRate = stats.control.shown > 0
    ? stats.control.converted / stats.control.shown
    : 0;

  const treatmentRPS = stats.treatment.shown > 0
    ? stats.treatment.revenue / stats.treatment.shown
    : 0;
  const controlRPS = stats.control.shown > 0
    ? stats.control.revenue / stats.control.shown
    : 0;

  // Calculate lift
  const conversionRateLift = controlRate > 0
    ? ((treatmentRate - controlRate) / controlRate) * 100
    : treatmentRate > 0 ? 100 : 0;

  const revenueLift = controlRPS > 0
    ? ((treatmentRPS - controlRPS) / controlRPS) * 100
    : treatmentRPS > 0 ? 100 : 0;

  // Calculate statistical significance
  const { chiSquared, pValue } = calculateChiSquared(
    stats.treatment.converted,
    stats.treatment.shown,
    stats.control.converted,
    stats.control.shown
  );

  const isSignificant = pValue < 0.05;
  const confidenceLevel = (1 - pValue) * 100;

  // Generate recommendation
  let recommendation: string;
  if (stats.treatment.shown < 50 || stats.control.shown < 50) {
    recommendation = "Insufficient data - continue test";
  } else if (!isSignificant) {
    recommendation = "No significant difference - continue test";
  } else if (treatmentRate > controlRate) {
    recommendation = "Treatment (re-ranking) wins - consider rolling out";
  } else {
    recommendation = "Control (default order) wins - review re-ranking algorithm";
  }

  // Calculate test duration
  const startDate = new Date(stats.testStartedAt);
  const lastUpdate = new Date(stats.lastUpdatedAt);
  const daysRunning = Math.ceil((lastUpdate.getTime() - startDate.getTime()) / 86400000);

  return {
    treatment: {
      shown: stats.treatment.shown,
      converted: stats.treatment.converted,
      revenue: Math.round(stats.treatment.revenue * 100) / 100,
      conversionRate: Math.round(treatmentRate * 10000) / 100,
      revenuePerSession: Math.round(treatmentRPS * 100) / 100,
    },
    control: {
      shown: stats.control.shown,
      converted: stats.control.converted,
      revenue: Math.round(stats.control.revenue * 100) / 100,
      conversionRate: Math.round(controlRate * 10000) / 100,
      revenuePerSession: Math.round(controlRPS * 100) / 100,
    },
    lift: {
      conversionRateLift: Math.round(conversionRateLift * 100) / 100,
      revenueLift: Math.round(revenueLift * 100) / 100,
    },
    significance: {
      chiSquared: Math.round(chiSquared * 1000) / 1000,
      pValue: Math.round(pValue * 10000) / 10000,
      isSignificant,
      confidenceLevel: Math.round(confidenceLevel * 100) / 100,
    },
    recommendation,
    isAutoStopped: stats.isAutoStopped,
    autoStopReason: stats.autoStopReason,
    testDuration: {
      startedAt: stats.testStartedAt,
      lastUpdatedAt: stats.lastUpdatedAt,
      daysRunning,
    },
  };
}

/**
 * Reset A/B test statistics (start a new test).
 */
export async function resetABTest(): Promise<void> {
  const freshStats: ABTestStats = {
    treatment: { shown: 0, carted: 0, converted: 0, revenue: 0 },
    control: { shown: 0, carted: 0, converted: 0, revenue: 0 },
    testStartedAt: new Date().toISOString(),
    lastUpdatedAt: new Date().toISOString(),
    isAutoStopped: false,
  };
  await abTestStatsStore.set("current", freshStats);
  logger.info("[RecoEngine] A/B test reset");
}
