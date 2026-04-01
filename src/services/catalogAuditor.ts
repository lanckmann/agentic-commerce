import { ShopifyClient } from "../shopifyClient.js";
import { SemanticEngine } from "../semanticEngine.js";
import { Product } from "../types/shopify.types.js";
import { SemanticEngineOutput, ProductInput } from "../types/semantic.types.js";
import { MetafieldInput } from "../types/shopify.types.js";
import { semanticIndexStore } from "../cache/redisClient.js";
import { getRedisSearchService } from "./redisSearchService.js";
import { logger } from "../utils/logger.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface CatalogAuditConfig {
  /** Maximum products to process in a single audit run (0 = unlimited). */
  maxProducts?: number;
  /** Number of products to process per batch before pausing for rate limits. */
  batchSize?: number;
  /** Delay in ms between batches to respect Shopify and Anthropic rate limits. */
  batchDelayMs?: number;
  /** Delay in ms between individual product LLM calls within a batch. */
  itemDelayMs?: number;
  /** If true, re-process products that already have agentic metafields. */
  forceReprocess?: boolean;
  /** Shopify metafield namespace for agentic data. */
  metafieldNamespace?: string;
}

export interface AuditProductResult {
  productId: string;
  productTitle: string;
  status: "processed" | "skipped" | "failed";
  reason?: string;
  processingTimeMs?: number;
}

export interface CatalogAuditReport {
  merchantDomain: string;
  startedAt: string;
  completedAt: string;
  totalProducts: number;
  processed: number;
  skipped: number;
  failed: number;
  results: AuditProductResult[];
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const DEFAULT_BATCH_SIZE = 3;
const DEFAULT_BATCH_DELAY_MS = 2000;
const DEFAULT_ITEM_DELAY_MS = 1000;
const METAFIELD_NAMESPACE = "custom";

const _AGENTIC_METAFIELD_KEYS = [
  "agentic_description",
  "agentic_product_facts",
  "agentic_shipping_policy",
  "agentic_return_policy",
] as const;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Determines whether a product already has complete agentic metafield data.
 * A product is considered "already processed" if it has the
 * `custom.agentic_description` metafield with a non-empty JSON value.
 */
function hasAgenticMetafields(product: Product): boolean {
  return product.metafields.some(
    (mf) =>
      mf.namespace === METAFIELD_NAMESPACE &&
      mf.key === "agentic_description" &&
      mf.value.length > 2 // non-empty JSON (not "{}" or "")
  );
}

/**
 * Convert a Shopify Product into the ProductInput shape expected by
 * SemanticEngine.processProduct().
 */
function toProductInput(product: Product): ProductInput {
  const firstVariant = product.variants[0];
  return {
    title: product.title,
    description: product.description || "",
    descriptionHtml: product.descriptionHtml || undefined,
    price: firstVariant?.price ?? "0.00",
    metafields: product.metafields.map((mf) => ({
      namespace: mf.namespace,
      key: mf.key,
      value: mf.value,
      type: mf.type,
    })),
    variants: product.variants.slice(0, 20).map((v) => ({
      title: v.title,
      price: v.price,
      sku: v.sku,
    })),
  };
}

/**
 * Build the MetafieldInput array to persist SemanticEngineOutput back to
 * Shopify via the metafieldsSet mutation.
 */
function buildMetafieldInputs(
  productId: string,
  output: SemanticEngineOutput,
  namespace: string
): MetafieldInput[] {
  return [
    {
      ownerId: productId,
      namespace,
      key: "agentic_description",
      type: "json",
      value: JSON.stringify(output.agenticDescription),
    },
    {
      ownerId: productId,
      namespace,
      key: "agentic_product_facts",
      type: "json",
      value: JSON.stringify(output.productFacts),
    },
    {
      ownerId: productId,
      namespace,
      key: "agentic_shipping_policy",
      type: "json",
      value: JSON.stringify(output.shippingPolicy),
    },
    {
      ownerId: productId,
      namespace,
      key: "agentic_return_policy",
      type: "json",
      value: JSON.stringify(output.returnPolicy),
    },
  ];
}

/**
 * Cache the semantic output in Redis for ultra-fast retrieval by the MCP
 * search_catalog tool and product feed generators.
 */
async function cacheSemanticOutput(
  productId: string,
  output: SemanticEngineOutput
): Promise<void> {
  await semanticIndexStore.set(productId, {
    productId,
    agenticDescription: output.agenticDescription,
    productFacts: output.productFacts,
    shippingPolicy: output.shippingPolicy,
    returnPolicy: output.returnPolicy,
    warnings: output.warnings,
    processingMetadata: output.processingMetadata,
    indexedAt: new Date().toISOString(),
  });
}

/**
 * Index a product in RediSearch for full-text search.
 * Called after semantic enrichment to enable performant O(log n) queries.
 */
async function indexProductForSearch(
  merchantDomain: string,
  product: Product,
  output: SemanticEngineOutput
): Promise<void> {
  try {
    const searchService = getRedisSearchService();
    if (searchService.isAvailable()) {
      await searchService.indexProduct(merchantDomain, product, output);
    }
  } catch (error) {
    logger.warn(
      { productId: product.id, error: error instanceof Error ? error.message : String(error) },
      "[CatalogAuditor] Failed to index product for search — continuing"
    );
  }
}

// ---------------------------------------------------------------------------
// Core Auditor
// ---------------------------------------------------------------------------

/**
 * Process a single product through the Semantic Engine, persist the output to
 * Shopify metafields, and cache it in Redis.
 */
async function processOneProduct(
  product: Product,
  shopifyClient: ShopifyClient,
  semanticEngine: SemanticEngine,
  namespace: string,
  merchantDomain: string
): Promise<AuditProductResult> {
  const startTime = Date.now();

  try {
    const input = toProductInput(product);
    const output = await semanticEngine.processProduct(input);

    // Persist to Shopify metafields
    const metafields = buildMetafieldInputs(product.id, output, namespace);
    const writeResult = await shopifyClient.writeProductMetafields(metafields);

    if (!writeResult.success) {
      logger.error(
        { productId: product.id, errors: writeResult.errors },
        "[CatalogAuditor] Failed to write metafields"
      );
      return {
        productId: product.id,
        productTitle: product.title,
        status: "failed",
        reason: `Metafield write failed: ${writeResult.errors.join(", ")}`,
        processingTimeMs: Date.now() - startTime,
      };
    }

    // Cache in Redis semantic index
    await cacheSemanticOutput(product.id, output);

    // Index in RediSearch for full-text search
    await indexProductForSearch(merchantDomain, product, output);

    logger.info(
      {
        productId: product.id,
        title: product.title,
        tokens: output.processingMetadata.inputTokens + output.processingMetadata.outputTokens,
        timeMs: Date.now() - startTime,
        warnings: output.warnings.length,
      },
      "[CatalogAuditor] Product processed successfully"
    );

    return {
      productId: product.id,
      productTitle: product.title,
      status: "processed",
      processingTimeMs: Date.now() - startTime,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    logger.error(
      { productId: product.id, title: product.title, error: errorMessage },
      "[CatalogAuditor] Failed to process product"
    );
    return {
      productId: product.id,
      productTitle: product.title,
      status: "failed",
      reason: errorMessage,
      processingTimeMs: Date.now() - startTime,
    };
  }
}

/**
 * Run a full catalog audit for a single merchant. Fetches all products,
 * identifies those missing agentic data, and processes them through the
 * Semantic Engine in rate-limit-aware batches.
 */
export async function runCatalogAudit(
  shopifyClient: ShopifyClient,
  semanticEngine: SemanticEngine,
  merchantDomain: string,
  config: CatalogAuditConfig = {}
): Promise<CatalogAuditReport> {
  const startedAt = new Date().toISOString();
  const batchSize = config.batchSize ?? DEFAULT_BATCH_SIZE;
  const batchDelayMs = config.batchDelayMs ?? DEFAULT_BATCH_DELAY_MS;
  const itemDelayMs = config.itemDelayMs ?? DEFAULT_ITEM_DELAY_MS;
  const forceReprocess = config.forceReprocess ?? false;
  const namespace = config.metafieldNamespace ?? METAFIELD_NAMESPACE;
  const maxProducts = config.maxProducts ?? 0;

  logger.info(
    { merchantDomain, batchSize, batchDelayMs, forceReprocess, maxProducts },
    "[CatalogAuditor] Starting catalog audit"
  );

  // Step 1: Fetch all products from the merchant's catalog
  const fetchOptions = maxProducts > 0 ? { maxProducts } : undefined;
  const allProducts = await shopifyClient.fetchProducts(fetchOptions);

  logger.info(
    { merchantDomain, totalProducts: allProducts.length },
    "[CatalogAuditor] Fetched product catalog"
  );

  // Step 2: Filter to products needing processing
  const productsToProcess = forceReprocess
    ? allProducts
    : allProducts.filter((p) => !hasAgenticMetafields(p));

  const skippedCount = allProducts.length - productsToProcess.length;

  if (skippedCount > 0) {
    logger.info(
      { skipped: skippedCount },
      "[CatalogAuditor] Skipping products that already have agentic data"
    );
  }

  if (productsToProcess.length === 0) {
    logger.info(
      { merchantDomain },
      "[CatalogAuditor] No products require processing — catalog is up to date"
    );
    return {
      merchantDomain,
      startedAt,
      completedAt: new Date().toISOString(),
      totalProducts: allProducts.length,
      processed: 0,
      skipped: skippedCount,
      failed: 0,
      results: [],
    };
  }

  logger.info(
    { toProcess: productsToProcess.length, total: allProducts.length },
    "[CatalogAuditor] Beginning semantic processing"
  );

  // Step 3: Process in controlled batches
  const results: AuditProductResult[] = [];
  let processed = 0;
  let failed = 0;

  for (let i = 0; i < productsToProcess.length; i += batchSize) {
    const batch = productsToProcess.slice(i, i + batchSize);
    const batchNum = Math.floor(i / batchSize) + 1;
    const totalBatches = Math.ceil(productsToProcess.length / batchSize);

    logger.info(
      { batch: batchNum, totalBatches, batchProducts: batch.length },
      "[CatalogAuditor] Processing batch"
    );

    // Process products within the batch sequentially to respect Anthropic rate limits
    for (const product of batch) {
      const result = await processOneProduct(
        product,
        shopifyClient,
        semanticEngine,
        namespace,
        merchantDomain
      );
      results.push(result);

      if (result.status === "processed") {
        processed++;
      } else if (result.status === "failed") {
        failed++;
      }

      // Delay between individual LLM calls within the batch
      if (batch.indexOf(product) < batch.length - 1) {
        await sleep(itemDelayMs);
      }
    }

    // Delay between batches to let Shopify and Anthropic rate limits recover
    if (i + batchSize < productsToProcess.length) {
      logger.info(
        { delayMs: batchDelayMs, nextBatch: batchNum + 1 },
        "[CatalogAuditor] Pausing between batches for rate limit headroom"
      );
      await sleep(batchDelayMs);
    }
  }

  const report: CatalogAuditReport = {
    merchantDomain,
    startedAt,
    completedAt: new Date().toISOString(),
    totalProducts: allProducts.length,
    processed,
    skipped: skippedCount,
    failed,
    results,
  };

  logger.info(
    {
      merchantDomain,
      totalProducts: report.totalProducts,
      processed: report.processed,
      skipped: report.skipped,
      failed: report.failed,
      durationMs: new Date(report.completedAt).getTime() - new Date(report.startedAt).getTime(),
    },
    "[CatalogAuditor] Catalog audit complete"
  );

  return report;
}

// ---------------------------------------------------------------------------
// Async trigger — fire-and-forget for post-onboarding initialization
// ---------------------------------------------------------------------------

const activeAudits = new Map<string, boolean>();

/**
 * Trigger an asynchronous catalog audit for a merchant. This is designed to be
 * called after OAuth onboarding completes. It runs in the background and will
 * not block the caller.
 *
 * Only one audit per merchant domain can run at a time. Duplicate requests
 * for the same domain are silently ignored.
 */
export function triggerCatalogAuditAsync(
  shopifyClient: ShopifyClient,
  semanticEngine: SemanticEngine,
  merchantDomain: string,
  config?: CatalogAuditConfig
): void {
  if (activeAudits.get(merchantDomain)) {
    logger.warn(
      { merchantDomain },
      "[CatalogAuditor] Audit already in progress for this merchant — skipping"
    );
    return;
  }

  activeAudits.set(merchantDomain, true);

  logger.info(
    { merchantDomain },
    "[CatalogAuditor] Triggering async catalog audit"
  );

  runCatalogAudit(shopifyClient, semanticEngine, merchantDomain, config)
    .then((report) => {
      logger.info(
        {
          merchantDomain,
          processed: report.processed,
          failed: report.failed,
          skipped: report.skipped,
        },
        "[CatalogAuditor] Async audit finished"
      );
    })
    .catch((error) => {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      logger.error(
        { merchantDomain, error: errorMessage },
        "[CatalogAuditor] Async audit failed"
      );
    })
    .finally(() => {
      activeAudits.delete(merchantDomain);
    });
}

/**
 * Check whether an audit is currently running for a given merchant.
 */
export function isAuditInProgress(merchantDomain: string): boolean {
  return activeAudits.get(merchantDomain) === true;
}
