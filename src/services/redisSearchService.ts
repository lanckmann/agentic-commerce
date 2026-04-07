/**
 * Redis Search Service
 * High-performance full-text search using RediSearch module
 * Replaces O(n) linear scan with O(log n) indexed search
 */

import { getRedisClient } from "../cache/redisClient.js";
import { Product } from "../types/shopify.types.js";
import { SemanticEngineOutput } from "../types/semantic.types.js";
import { logger } from "../utils/logger.js";
import type { Redis as RedisClient } from "ioredis";

// ─── Constants ─────────────────────────────────────────────────────────────

const INDEX_NAME = "idx:products";
const DOC_PREFIX = "product:";
const _SCHEMA_VERSION = 1;

// ─── Types ─────────────────────────────────────────────────────────────────

export interface IndexedProduct {
  id: string;
  merchantDomain: string;
  title: string;
  description: string;
  tags: string;
  variants: string;
  productType: string;
  vendor: string;
  price: number;
  available: number; // 1 = available, 0 = not available
  enriched: number; // 1 = has semantic data, 0 = raw only
  agenticDescription: string;
  indexedAt: number;
}

export interface SearchFilters {
  minPrice?: number;
  maxPrice?: number;
  category?: string;
  available?: boolean;
  enrichedOnly?: boolean;
}

export interface SearchResult {
  productId: string;
  merchantDomain: string;
  score: number;
  title: string;
  description: string;
  price: number;
  productType: string;
  agenticDescription: string | null;
}

export interface SearchMetrics {
  queryTimeMs: number;
  totalResults: number;
  returnedResults: number;
}

// ─── Index Schema Definition ───────────────────────────────────────────────

const INDEX_SCHEMA = [
  // Full-text searchable fields with weights
  "title", "TEXT", "WEIGHT", "5.0", "SORTABLE",
  "description", "TEXT", "WEIGHT", "2.0",
  "tags", "TEXT", "WEIGHT", "3.0",
  "variants", "TEXT", "WEIGHT", "1.0",
  "agenticDescription", "TEXT", "WEIGHT", "4.0",
  // Filterable fields
  "merchantDomain", "TAG", "SORTABLE",
  "productType", "TAG", "SORTABLE",
  "vendor", "TAG",
  "price", "NUMERIC", "SORTABLE",
  "available", "NUMERIC",
  "enriched", "NUMERIC",
  "indexedAt", "NUMERIC", "SORTABLE",
];

// ─── Service Class ─────────────────────────────────────────────────────────

export class RedisSearchService {
  private client: RedisClient;
  private indexReady: boolean = false;

  constructor() {
    this.client = getRedisClient() as unknown as RedisClient;
  }

  /**
   * Initialize the search index. Called at startup.
   * Creates the index if it doesn't exist, or verifies it's compatible.
   */
  async initializeIndex(): Promise<void> {
    const startTime = Date.now();

    try {
      // Check if index exists
      const indexInfo = await this.getIndexInfo();
      
      if (indexInfo) {
        logger.info(
          { indexName: INDEX_NAME, numDocs: indexInfo.numDocs },
          "[RedisSearch] Index already exists"
        );
        this.indexReady = true;
        return;
      }

      // Create the index
      await this.createIndex();
      this.indexReady = true;

      logger.info(
        { indexName: INDEX_NAME, durationMs: Date.now() - startTime },
        "[RedisSearch] Index created successfully"
      );
    } catch (error) {
      // RediSearch module might not be available
      const errorMessage = error instanceof Error ? error.message : String(error);
      
      if (errorMessage.includes("unknown command") || errorMessage.includes("ERR unknown")) {
        logger.warn(
          "[RedisSearch] RediSearch module not available - falling back to linear scan"
        );
        this.indexReady = false;
        return;
      }

      logger.error(
        { error: errorMessage },
        "[RedisSearch] Failed to initialize index"
      );
      throw error;
    }
  }

  /**
   * Check if RediSearch is available and index is ready
   */
  isAvailable(): boolean {
    return this.indexReady;
  }

  /**
   * Get information about the current index
   */
  private async getIndexInfo(): Promise<{ numDocs: number; numTerms: number } | null> {
    try {
      const info = await this.client.call("FT.INFO", INDEX_NAME) as unknown[];
      
      // Parse the flat array response into key-value pairs
      const infoMap = new Map<string, unknown>();
      for (let i = 0; i < info.length; i += 2) {
        infoMap.set(String(info[i]), info[i + 1]);
      }

      return {
        numDocs: Number(infoMap.get("num_docs")) || 0,
        numTerms: Number(infoMap.get("num_terms")) || 0,
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      if (errorMessage.includes("Unknown Index name") || errorMessage.includes("no such index")) {
        return null;
      }
      throw error;
    }
  }

  /**
   * Create the search index with the defined schema
   */
  private async createIndex(): Promise<void> {
    await this.client.call(
      "FT.CREATE",
      INDEX_NAME,
      "ON", "HASH",
      "PREFIX", "1", DOC_PREFIX,
      "SCHEMA",
      ...INDEX_SCHEMA
    );
  }

  /**
   * Drop and recreate the index (for schema changes or full reindex)
   */
  async recreateIndex(): Promise<void> {
    const startTime = Date.now();

    try {
      // Drop existing index (DD = delete documents too)
      await this.client.call("FT.DROPINDEX", INDEX_NAME, "DD");
      logger.info("[RedisSearch] Dropped existing index");
    } catch (error) {
      // Index might not exist, that's fine
      const errorMessage = error instanceof Error ? error.message : String(error);
      if (!errorMessage.includes("Unknown Index name")) {
        logger.warn({ error: errorMessage }, "[RedisSearch] Error dropping index");
      }
    }

    await this.createIndex();
    this.indexReady = true;

    logger.info(
      { durationMs: Date.now() - startTime },
      "[RedisSearch] Index recreated successfully"
    );
  }

  /**
   * Index a single product. Called when a product is enriched.
   */
  async indexProduct(
    merchantDomain: string,
    product: Product,
    semanticOutput?: SemanticEngineOutput
  ): Promise<void> {
    if (!this.indexReady) {
      logger.debug("[RedisSearch] Index not ready, skipping indexation");
      return;
    }

    const docKey = `${DOC_PREFIX}${merchantDomain}:${product.id}`;
    const firstVariant = product.variants[0];
    const price = firstVariant ? parseFloat(firstVariant.price) || 0 : 0;
    const totalInventory = product.variants.reduce(
      (sum, v) => sum + (v.inventoryQuantity ?? 0),
      0
    );

    const doc: IndexedProduct = {
      id: product.id,
      merchantDomain,
      title: product.title,
      description: this.stripHtml(product.descriptionHtml || product.description || ""),
      tags: product.tags.join(" "),
      variants: product.variants.map(v => v.title).join(" "),
      productType: product.productType || "",
      vendor: product.vendor || "",
      price,
      available: totalInventory > 0 ? 1 : 0,
      enriched: semanticOutput ? 1 : 0,
      agenticDescription: semanticOutput?.agenticDescription?.fullDescription || "",
      indexedAt: Date.now(),
    };

    try {
      // Use HSET to store the document (RediSearch indexes HASH keys automatically)
      const fields: string[] = [];
      for (const [key, value] of Object.entries(doc)) {
        fields.push(key, String(value));
      }

      await this.client.hset(docKey, ...fields);

      logger.debug(
        { productId: product.id, merchantDomain },
        "[RedisSearch] Product indexed"
      );
    } catch (error) {
      logger.error(
        { productId: product.id, error: error instanceof Error ? error.message : String(error) },
        "[RedisSearch] Failed to index product"
      );
    }
  }

  /**
   * Index multiple products in batch. Used for full reindexation.
   */
  async indexProductsBatch(
    merchantDomain: string,
    products: Product[],
    semanticCache: Map<string, SemanticEngineOutput>
  ): Promise<{ indexed: number; failed: number; durationMs: number }> {
    const startTime = Date.now();
    let indexed = 0;
    let failed = 0;

    // Process in batches to avoid overwhelming Redis
    const BATCH_SIZE = 100;
    
    for (let i = 0; i < products.length; i += BATCH_SIZE) {
      const batch = products.slice(i, i + BATCH_SIZE);
      const pipeline = this.client.pipeline();

      for (const product of batch) {
        const docKey = `${DOC_PREFIX}${merchantDomain}:${product.id}`;
        const firstVariant = product.variants[0];
        const price = firstVariant ? parseFloat(firstVariant.price) || 0 : 0;
        const totalInventory = product.variants.reduce(
          (sum, v) => sum + (v.inventoryQuantity ?? 0),
          0
        );
        const semanticOutput = semanticCache.get(product.id);

        const fields: string[] = [
          "id", product.id,
          "merchantDomain", merchantDomain,
          "title", product.title,
          "description", this.stripHtml(product.descriptionHtml || product.description || ""),
          "tags", product.tags.join(" "),
          "variants", product.variants.map(v => v.title).join(" "),
          "productType", product.productType || "",
          "vendor", product.vendor || "",
          "price", String(price),
          "available", totalInventory > 0 ? "1" : "0",
          "enriched", semanticOutput ? "1" : "0",
          "agenticDescription", semanticOutput?.agenticDescription?.fullDescription || "",
          "indexedAt", String(Date.now()),
        ];

        pipeline.hset(docKey, ...fields);
      }

      try {
        await pipeline.exec();
        indexed += batch.length;
      } catch (error) {
        logger.error(
          { batchStart: i, error: error instanceof Error ? error.message : String(error) },
          "[RedisSearch] Batch indexing failed"
        );
        failed += batch.length;
      }
    }

    const durationMs = Date.now() - startTime;

    logger.info(
      { merchantDomain, indexed, failed, durationMs, productsPerSec: Math.round(indexed / (durationMs / 1000)) },
      "[RedisSearch] Batch indexation complete"
    );

    return { indexed, failed, durationMs };
  }

  /**
   * Search products with full-text query and optional filters.
   * Returns scored results sorted by relevance.
   */
  async search(
    merchantDomain: string,
    query: string,
    maxResults: number = 10,
    filters?: SearchFilters
  ): Promise<{ results: SearchResult[]; metrics: SearchMetrics }> {
    const startTime = Date.now();

    if (!this.indexReady) {
      return {
        results: [],
        metrics: { queryTimeMs: 0, totalResults: 0, returnedResults: 0 },
      };
    }

    // Build the search query
    const queryParts: string[] = [];

    // Merchant domain filter (always required)
    queryParts.push(`@merchantDomain:{${this.escapeTag(merchantDomain)}}`);

    // Full-text search query
    if (query && query.trim()) {
      const searchTerms = query
        .trim()
        .split(/\s+/)
        .map(term => this.escapeSearch(term))
        .join(" ");
      queryParts.push(`(${searchTerms})`);
    }

    // Apply filters
    if (filters) {
      if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
        const min = filters.minPrice ?? 0;
        const max = filters.maxPrice ?? "+inf";
        queryParts.push(`@price:[${min} ${max}]`);
      }

      if (filters.category) {
        queryParts.push(`@productType:{${this.escapeTag(filters.category)}}`);
      }

      if (filters.available !== undefined) {
        queryParts.push(`@available:[${filters.available ? 1 : 0} ${filters.available ? 1 : 0}]`);
      }

      if (filters.enrichedOnly) {
        queryParts.push("@enriched:[1 1]");
      }
    }

    const searchQuery = queryParts.join(" ");

    try {
      // Execute the search
      const rawResults = await this.client.call(
        "FT.SEARCH",
        INDEX_NAME,
        searchQuery,
        "LIMIT", "0", String(maxResults),
        "WITHSCORES",
        "RETURN", "7", "id", "title", "description", "price", "productType", "agenticDescription", "merchantDomain"
      ) as unknown[];

      const totalResults = Number(rawResults[0]) || 0;
      const results: SearchResult[] = [];

      // Parse results (format: [total, docKey1, score1, [field1, value1, ...], docKey2, ...])
      let i = 1;
      while (i < rawResults.length) {
        const docKey = String(rawResults[i]);
        const score = parseFloat(String(rawResults[i + 1])) || 0;
        const fields = rawResults[i + 2] as string[];
        
        if (!fields || !Array.isArray(fields)) {
          i += 3;
          continue;
        }

        // Parse fields array into object
        const fieldMap = new Map<string, string>();
        for (let j = 0; j < fields.length; j += 2) {
          fieldMap.set(fields[j], fields[j + 1]);
        }

        results.push({
          productId: fieldMap.get("id") || docKey.replace(DOC_PREFIX, "").split(":").slice(1).join(":"),
          merchantDomain: fieldMap.get("merchantDomain") || merchantDomain,
          score,
          title: fieldMap.get("title") || "",
          description: fieldMap.get("description") || "",
          price: parseFloat(fieldMap.get("price") || "0"),
          productType: fieldMap.get("productType") || "",
          agenticDescription: fieldMap.get("agenticDescription") || null,
        });

        i += 3;
      }

      const queryTimeMs = Date.now() - startTime;

      logger.debug(
        { merchantDomain, query, totalResults, returnedResults: results.length, queryTimeMs },
        "[RedisSearch] Search completed"
      );

      return {
        results,
        metrics: {
          queryTimeMs,
          totalResults,
          returnedResults: results.length,
        },
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error(
        { query: searchQuery, error: errorMessage },
        "[RedisSearch] Search failed"
      );

      return {
        results: [],
        metrics: {
          queryTimeMs: Date.now() - startTime,
          totalResults: 0,
          returnedResults: 0,
        },
      };
    }
  }

  /**
   * Remove a product from the index
   */
  async removeProduct(merchantDomain: string, productId: string): Promise<void> {
    if (!this.indexReady) return;

    const docKey = `${DOC_PREFIX}${merchantDomain}:${productId}`;
    
    try {
      await this.client.del(docKey);
      logger.debug({ productId, merchantDomain }, "[RedisSearch] Product removed from index");
    } catch (error) {
      logger.error(
        { productId, error: error instanceof Error ? error.message : String(error) },
        "[RedisSearch] Failed to remove product"
      );
    }
  }

  /**
   * Get index statistics
   */
  async getStats(): Promise<{
    indexName: string;
    numDocs: number;
    numTerms: number;
    indexSize: number;
    isAvailable: boolean;
  }> {
    if (!this.indexReady) {
      return {
        indexName: INDEX_NAME,
        numDocs: 0,
        numTerms: 0,
        indexSize: 0,
        isAvailable: false,
      };
    }

    try {
      const info = await this.client.call("FT.INFO", INDEX_NAME) as unknown[];
      
      const infoMap = new Map<string, unknown>();
      for (let i = 0; i < info.length; i += 2) {
        infoMap.set(String(info[i]), info[i + 1]);
      }

      return {
        indexName: INDEX_NAME,
        numDocs: Number(infoMap.get("num_docs")) || 0,
        numTerms: Number(infoMap.get("num_terms")) || 0,
        indexSize: Number(infoMap.get("inverted_sz_mb")) * 1024 * 1024 || 0,
        isAvailable: true,
      };
    } catch (error) {
      logger.error(
        { error: error instanceof Error ? error.message : String(error) },
        "[RedisSearch] Failed to get stats"
      );
      return {
        indexName: INDEX_NAME,
        numDocs: 0,
        numTerms: 0,
        indexSize: 0,
        isAvailable: false,
      };
    }
  }

  // ─── Private Helpers ─────────────────────────────────────────────────────

  private stripHtml(html: string): string {
    return html
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  private escapeSearch(term: string): string {
    // Escape special RediSearch characters
    return term.replace(/[\\@!{}[\]()"|~*:^-]/g, "\\$&");
  }

  private escapeTag(value: string): string {
    // Escape special characters for TAG fields and replace spaces with escaped spaces
    return value
      .replace(/[\\@!{}[\]()"|~*:^-]/g, "\\$&")
      .replace(/ /g, "\\ ");
  }
}

// ─── Singleton Instance ────────────────────────────────────────────────────

let redisSearchInstance: RedisSearchService | null = null;

export function getRedisSearchService(): RedisSearchService {
  if (!redisSearchInstance) {
    redisSearchInstance = new RedisSearchService();
  }
  return redisSearchInstance;
}

/**
 * Initialize RediSearch at startup. Safe to call multiple times.
 */
export async function initializeRedisSearch(): Promise<void> {
  const service = getRedisSearchService();
  await service.initializeIndex();
}
