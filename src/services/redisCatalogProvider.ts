import { Product } from "../types/shopify.types.js";
import {
  SemanticEngineOutput,
  AgenticDescription,
  ProductFacts,
  ShippingPolicy,
  ReturnPolicy,
} from "../types/semantic.types.js";
import { semanticIndexStore } from "../cache/redisClient.js";
import { getShopifyClientForMerchant } from "./merchantRegistry.js";
import { getRedisSearchService, SearchFilters } from "./redisSearchService.js";
import { logger } from "../utils/logger.js";
import type {
  CatalogDataProvider,
  ProductWithPrice,
} from "../mcp/ucpMappers.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Simple keyword-based search filter. Matches the query against the product
 * title, description, and variant titles. Case-insensitive.
 */
function matchesQuery(product: Product, query: string): boolean {
  const lowerQuery = query.toLowerCase();
  const terms = lowerQuery.split(/\s+/).filter((t) => t.length > 0);

  const corpus = [
    product.title,
    product.description,
    ...product.variants.map((v) => v.title),
  ]
    .join(" ")
    .toLowerCase();

  // Every search term must appear somewhere in the corpus
  return terms.every((term) => corpus.includes(term));
}

/**
 * Build a minimal fallback SemanticEngineOutput from raw Shopify product data
 * when no cached semantic index entry exists.
 */
function buildFallbackOutput(product: Product): SemanticEngineOutput {
  const plainDescription =
    (product.descriptionHtml || product.description || "")
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim();

  const fallbackDescription: AgenticDescription = {
    facts: plainDescription.slice(0, 300),
    feel: "",
    proof: "",
    fullDescription: plainDescription,
  };

  const fallbackFacts: ProductFacts = {
    productType: "MISSING_DATA",
    dimensions: {
      length: "MISSING_DATA",
      width: "MISSING_DATA",
      height: "MISSING_DATA",
      unit: "MISSING_DATA",
    },
    weight: "MISSING_DATA",
    materials: "MISSING_DATA",
    quantitativeSpecs: {},
  };

  const fallbackShipping: ShippingPolicy = {
    freeShippingThreshold: "MISSING_DATA",
    estimatedDeliveryDays: "MISSING_DATA",
    shippingCost: "MISSING_DATA",
    internationalAvailable: "MISSING_DATA",
    carriers: "MISSING_DATA",
    restrictions: "MISSING_DATA",
  };

  const fallbackReturn: ReturnPolicy = {
    returnWindowDays: "MISSING_DATA",
    refundType: "MISSING_DATA",
    conditionsRequired: "MISSING_DATA",
    returnShippingPaidBy: "MISSING_DATA",
    restockingFeePercent: "MISSING_DATA",
    nonReturnableItems: "MISSING_DATA",
    applicableCountryIso: "MISSING_DATA",
  };

  return {
    originalDescription: plainDescription,
    agenticDescription: fallbackDescription,
    productFacts: fallbackFacts,
    shippingPolicy: fallbackShipping,
    returnPolicy: fallbackReturn,
    warnings: ["Semantic data not available — using raw Shopify description as fallback"],
    processingMetadata: {
      model: "fallback",
      inputTokens: 0,
      outputTokens: 0,
      processingTimeMs: 0,
    },
  };
}

/**
 * Attempt to reconstruct a full SemanticEngineOutput from the cached Redis
 * entry. The store uses `unknown` typed fields, so we cast carefully.
 */
function hydrateFromCache(cached: {
  productId: string;
  agenticDescription: unknown;
  productFacts: unknown;
  shippingPolicy: unknown;
  returnPolicy: unknown;
  warnings: string[];
  processingMetadata: {
    model: string;
    inputTokens: number;
    outputTokens: number;
    processingTimeMs: number;
  };
  indexedAt: string;
}): SemanticEngineOutput {
  return {
    originalDescription: "",
    agenticDescription: cached.agenticDescription as AgenticDescription,
    productFacts: cached.productFacts as ProductFacts,
    shippingPolicy: cached.shippingPolicy as ShippingPolicy,
    returnPolicy: cached.returnPolicy as ReturnPolicy,
    warnings: cached.warnings,
    processingMetadata: cached.processingMetadata,
  };
}

/**
 * Build a SemanticEngineOutput from a RediSearch hit that has agenticDescription.
 */
function buildFallbackFromSearchHit(hit: {
  title: string;
  description: string;
  agenticDescription: string | null;
}): SemanticEngineOutput {
  const fallbackDescription: AgenticDescription = {
    facts: hit.title,
    feel: "",
    proof: "",
    fullDescription: hit.agenticDescription || hit.description,
  };

  return {
    originalDescription: hit.description,
    agenticDescription: fallbackDescription,
    productFacts: {
      productType: "MISSING_DATA",
      dimensions: {
        length: "MISSING_DATA",
        width: "MISSING_DATA",
        height: "MISSING_DATA",
        unit: "MISSING_DATA",
      },
      weight: "MISSING_DATA",
      materials: "MISSING_DATA",
      quantitativeSpecs: {},
    },
    shippingPolicy: {
      freeShippingThreshold: "MISSING_DATA",
      estimatedDeliveryDays: "MISSING_DATA",
      shippingCost: "MISSING_DATA",
      internationalAvailable: "MISSING_DATA",
      carriers: "MISSING_DATA",
      restrictions: "MISSING_DATA",
    },
    returnPolicy: {
      returnWindowDays: "MISSING_DATA",
      refundType: "MISSING_DATA",
      conditionsRequired: "MISSING_DATA",
      returnShippingPaidBy: "MISSING_DATA",
      restockingFeePercent: "MISSING_DATA",
      nonReturnableItems: "MISSING_DATA",
      applicableCountryIso: "MISSING_DATA",
    },
    warnings: ["Partial semantic data from search index"],
    processingMetadata: {
      model: "search_index",
      inputTokens: 0,
      outputTokens: 0,
      processingTimeMs: 0,
    },
  };
}

/**
 * Build a minimal SemanticEngineOutput from title and description only.
 */
function buildMinimalFallback(title: string, description: string): SemanticEngineOutput {
  const fallbackDescription: AgenticDescription = {
    facts: title,
    feel: "",
    proof: "",
    fullDescription: description || title,
  };

  return {
    originalDescription: description,
    agenticDescription: fallbackDescription,
    productFacts: {
      productType: "MISSING_DATA",
      dimensions: {
        length: "MISSING_DATA",
        width: "MISSING_DATA",
        height: "MISSING_DATA",
        unit: "MISSING_DATA",
      },
      weight: "MISSING_DATA",
      materials: "MISSING_DATA",
      quantitativeSpecs: {},
    },
    shippingPolicy: {
      freeShippingThreshold: "MISSING_DATA",
      estimatedDeliveryDays: "MISSING_DATA",
      shippingCost: "MISSING_DATA",
      internationalAvailable: "MISSING_DATA",
      carriers: "MISSING_DATA",
      restrictions: "MISSING_DATA",
    },
    returnPolicy: {
      returnWindowDays: "MISSING_DATA",
      refundType: "MISSING_DATA",
      conditionsRequired: "MISSING_DATA",
      returnShippingPaidBy: "MISSING_DATA",
      restockingFeePercent: "MISSING_DATA",
      nonReturnableItems: "MISSING_DATA",
      applicableCountryIso: "MISSING_DATA",
    },
    warnings: ["Minimal fallback - no semantic data available"],
    processingMetadata: {
      model: "minimal_fallback",
      inputTokens: 0,
      outputTokens: 0,
      processingTimeMs: 0,
    },
  };
}

// ---------------------------------------------------------------------------
// Provider implementation
// ---------------------------------------------------------------------------

export interface SearchOptions {
  filters?: SearchFilters;
  useRedisSearch?: boolean;
}

export class RedisCatalogProvider implements CatalogDataProvider {
  /**
   * Search products using RediSearch (O(log n)) with fallback to linear scan (O(n)).
   * Enriches results with cached semantic data from Redis.
   */
  async searchProducts(
    merchantDomain: string,
    query: string,
    maxResults: number,
    options?: SearchOptions
  ): Promise<ProductWithPrice[]> {
    const startTime = Date.now();
    const searchService = getRedisSearchService();
    const useRedisSearch = options?.useRedisSearch !== false && searchService.isAvailable();

    if (useRedisSearch) {
      return this.searchWithRediSearch(merchantDomain, query, maxResults, options?.filters, startTime);
    }

    return this.searchWithLinearScan(merchantDomain, query, maxResults, startTime);
  }

  /**
   * Performant search using RediSearch full-text index - O(log n)
   */
  private async searchWithRediSearch(
    merchantDomain: string,
    query: string,
    maxResults: number,
    filters: SearchFilters | undefined,
    startTime: number
  ): Promise<ProductWithPrice[]> {
    const searchService = getRedisSearchService();

    const { results: searchResults, metrics } = await searchService.search(
      merchantDomain,
      query,
      maxResults,
      filters
    );

    if (searchResults.length === 0) {
      logger.info(
        { merchantDomain, query, queryTimeMs: metrics.queryTimeMs },
        "[RedisCatalogProvider] RediSearch returned no results"
      );
      return [];
    }

    // Enrich search results with full semantic data from cache
    const results: ProductWithPrice[] = [];

    for (const hit of searchResults) {
      const cached = await semanticIndexStore.get(hit.productId);

      let semanticOutput: SemanticEngineOutput;

      if (cached) {
        semanticOutput = hydrateFromCache(cached);
      } else if (hit.agenticDescription) {
        // Use data from search index if no cache entry
        semanticOutput = buildFallbackFromSearchHit(hit);
      } else {
        // Minimal fallback
        semanticOutput = buildMinimalFallback(hit.title, hit.description);
      }

      results.push({
        semanticOutput,
        rawPrice: String(hit.price),
        productId: hit.productId,
        barcode: null,
      });
    }

    const totalTimeMs = Date.now() - startTime;

    logger.info(
      {
        merchantDomain,
        query,
        matched: results.length,
        totalResults: metrics.totalResults,
        searchTimeMs: metrics.queryTimeMs,
        totalTimeMs,
        method: "redisearch",
      },
      "[RedisCatalogProvider] Search completed"
    );

    return results;
  }

  /**
   * Fallback linear scan search - O(n)
   * Used when RediSearch is not available or explicitly disabled.
   */
  private async searchWithLinearScan(
    merchantDomain: string,
    query: string,
    maxResults: number,
    startTime: number
  ): Promise<ProductWithPrice[]> {
    const client = await getShopifyClientForMerchant(merchantDomain);

    if (!client) {
      logger.error(
        { merchantDomain },
        "[RedisCatalogProvider] No ShopifyClient available for merchant"
      );
      return [];
    }

    // Fetch products from Shopify (uses existing pagination + rate-limit logic)
    const allProducts = await client.fetchProducts();

    // Filter by query
    const matched = allProducts
      .filter((p) => matchesQuery(p, query))
      .slice(0, maxResults);

    // Enrich each product with semantic data from Redis (or fallback)
    const results: ProductWithPrice[] = [];

    for (const product of matched) {
      const cached = await semanticIndexStore.get(product.id);

      const semanticOutput = cached
        ? hydrateFromCache(cached)
        : buildFallbackOutput(product);

      if (cached) {
        logger.debug(
          { productId: product.id },
          "[RedisCatalogProvider] Enriched product from semantic index"
        );
      }

      const firstVariant = product.variants[0];

      results.push({
        semanticOutput,
        rawPrice: firstVariant?.price ?? "0.00",
        productId: product.id,
        barcode: firstVariant?.barcode ?? null,
      });
    }

    const totalTimeMs = Date.now() - startTime;

    logger.info(
      {
        merchantDomain,
        query,
        matched: results.length,
        total: allProducts.length,
        totalTimeMs,
        method: "linear_scan",
      },
      "[RedisCatalogProvider] Search completed (linear scan fallback)"
    );

    return results;
  }

  getProductUrl(merchantDomain: string, productId: string): string {
    // Extract the numeric ID or handle from the GID for the URL path.
    // Product IDs from Shopify come as gid://shopify/Product/1234 — we need
    // to use the handle for the storefront URL. Since we don't have the handle
    // here, we fall back to the /products/ path with the numeric ID which
    // Shopify redirects correctly.
    const numericId = productId.replace(/^gid:\/\/shopify\/Product\//, "");
    return `https://${merchantDomain}/products/${numericId}`;
  }

  /**
   * Fetch all products for a merchant. Used by the OpenAI product feed
   * endpoint to generate the full catalog feed.
   */
  async fetchAllProducts(merchantDomain: string): Promise<Product[]> {
    const client = await getShopifyClientForMerchant(merchantDomain);

    if (!client) {
      logger.error(
        { merchantDomain },
        "[RedisCatalogProvider] No ShopifyClient available for merchant"
      );
      return [];
    }

    return client.fetchProducts();
  }
}

export function createRedisCatalogProvider(): RedisCatalogProvider {
  return new RedisCatalogProvider();
}
