/**
 * Search Reindex Service
 * Handles full catalog reindexation for RediSearch
 */

import { getRedisSearchService } from "./redisSearchService.js";
import { getShopifyClientForMerchant } from "./merchantRegistry.js";
import { semanticIndexStore } from "../cache/redisClient.js";
import { SemanticEngineOutput } from "../types/semantic.types.js";
import { logger } from "../utils/logger.js";

// ─── Types ─────────────────────────────────────────────────────────────────

export interface ReindexResult {
  merchantDomain: string;
  startedAt: string;
  completedAt: string;
  totalProducts: number;
  indexed: number;
  failed: number;
  durationMs: number;
  productsPerSecond: number;
}

export interface ReindexProgress {
  merchantDomain: string;
  status: "running" | "completed" | "failed";
  progress: number;
  totalProducts: number;
  indexed: number;
  startedAt: string;
}

// ─── State ─────────────────────────────────────────────────────────────────

const activeReindexJobs = new Map<string, ReindexProgress>();

// ─── Main Reindex Function ─────────────────────────────────────────────────

/**
 * Perform a full reindexation of all products for a merchant.
 * This fetches all products from Shopify, retrieves their semantic data
 * from the cache, and indexes them in RediSearch.
 */
export async function reindexMerchantCatalog(
  merchantDomain: string,
  options: { recreateIndex?: boolean } = {}
): Promise<ReindexResult> {
  const startedAt = new Date().toISOString();
  const startTime = Date.now();

  // Check if already running
  if (activeReindexJobs.has(merchantDomain)) {
    throw new Error(`Reindex already in progress for ${merchantDomain}`);
  }

  // Initialize progress tracking
  activeReindexJobs.set(merchantDomain, {
    merchantDomain,
    status: "running",
    progress: 0,
    totalProducts: 0,
    indexed: 0,
    startedAt,
  });

  try {
    const searchService = getRedisSearchService();

    if (!searchService.isAvailable()) {
      throw new Error("RediSearch is not available");
    }

    // Optionally recreate the index (drops all existing data)
    if (options.recreateIndex) {
      logger.info({ merchantDomain }, "[Reindex] Recreating search index");
      await searchService.recreateIndex();
    }

    // Fetch all products from Shopify
    const client = await getShopifyClientForMerchant(merchantDomain);
    if (!client) {
      throw new Error(`No Shopify client available for ${merchantDomain}`);
    }

    logger.info({ merchantDomain }, "[Reindex] Fetching products from Shopify");
    const products = await client.fetchProducts();

    // Update progress
    const progress = activeReindexJobs.get(merchantDomain)!;
    progress.totalProducts = products.length;
    activeReindexJobs.set(merchantDomain, progress);

    logger.info(
      { merchantDomain, totalProducts: products.length },
      "[Reindex] Building semantic cache map"
    );

    // Build a map of semantic data from cache
    const semanticCache = new Map<string, SemanticEngineOutput>();
    
    for (const product of products) {
      const cached = await semanticIndexStore.get(product.id);
      if (cached) {
        semanticCache.set(product.id, {
          originalDescription: "",
          agenticDescription: cached.agenticDescription as SemanticEngineOutput["agenticDescription"],
          productFacts: cached.productFacts as SemanticEngineOutput["productFacts"],
          shippingPolicy: cached.shippingPolicy as SemanticEngineOutput["shippingPolicy"],
          returnPolicy: cached.returnPolicy as SemanticEngineOutput["returnPolicy"],
          warnings: cached.warnings,
          processingMetadata: cached.processingMetadata,
        });
      }
    }

    logger.info(
      { merchantDomain, withSemanticData: semanticCache.size, total: products.length },
      "[Reindex] Starting batch indexation"
    );

    // Index all products
    const result = await searchService.indexProductsBatch(
      merchantDomain,
      products,
      semanticCache
    );

    const completedAt = new Date().toISOString();
    const durationMs = Date.now() - startTime;

    // Update progress to completed
    progress.status = "completed";
    progress.indexed = result.indexed;
    progress.progress = 100;
    activeReindexJobs.set(merchantDomain, progress);

    const reindexResult: ReindexResult = {
      merchantDomain,
      startedAt,
      completedAt,
      totalProducts: products.length,
      indexed: result.indexed,
      failed: result.failed,
      durationMs,
      productsPerSecond: Math.round(result.indexed / (durationMs / 1000)),
    };

    logger.info(
      {
        merchantDomain,
        totalProducts: reindexResult.totalProducts,
        indexed: reindexResult.indexed,
        failed: reindexResult.failed,
        durationMs: reindexResult.durationMs,
        productsPerSecond: reindexResult.productsPerSecond,
      },
      "[Reindex] Reindexation completed"
    );

    return reindexResult;
  } catch (error) {
    const progress = activeReindexJobs.get(merchantDomain);
    if (progress) {
      progress.status = "failed";
      activeReindexJobs.set(merchantDomain, progress);
    }

    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error(
      { merchantDomain, error: errorMessage },
      "[Reindex] Reindexation failed"
    );

    throw error;
  } finally {
    // Clean up after a delay to allow status queries
    setTimeout(() => {
      activeReindexJobs.delete(merchantDomain);
    }, 60000);
  }
}

/**
 * Get the current status of a reindex operation.
 */
export function getReindexStatus(merchantDomain: string): ReindexProgress | null {
  return activeReindexJobs.get(merchantDomain) || null;
}

/**
 * Check if a reindex is currently running for a merchant.
 */
export function isReindexRunning(merchantDomain: string): boolean {
  const job = activeReindexJobs.get(merchantDomain);
  return job?.status === "running";
}

/**
 * Trigger an async reindex operation (fire-and-forget).
 */
export function triggerReindexAsync(
  merchantDomain: string,
  options: { recreateIndex?: boolean } = {}
): void {
  if (isReindexRunning(merchantDomain)) {
    logger.warn(
      { merchantDomain },
      "[Reindex] Reindex already in progress — skipping"
    );
    return;
  }

  logger.info({ merchantDomain }, "[Reindex] Triggering async reindex");

  reindexMerchantCatalog(merchantDomain, options).catch((error) => {
    logger.error(
      { merchantDomain, error: error instanceof Error ? error.message : String(error) },
      "[Reindex] Async reindex failed"
    );
  });
}
