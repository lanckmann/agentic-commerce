/**
 * Get Product Facts Handler
 * Single Responsibility: Handle get_product_facts MCP tool
 */

import { Tool } from "@modelcontextprotocol/sdk/types.js";
import { zodToJsonSchema } from "zod-to-json-schema";

import {
  GetProductFactsInputSchema,
  GetProductFactsInput,
} from "../../schemas/mcp.schemas.js";
import {
  CatalogDataProvider,
  MCPServerConfig,
  sanitizeErrorDetails,
} from "../ucpMappers.js";
import { logger } from "../../utils/logger.js";
import { ToolResult, makeError, makeSuccess } from "./types.js";

export function getGetProductFactsTool(): Tool {
  const jsonSchema = zodToJsonSchema(GetProductFactsInputSchema, {
    $refStrategy: "none",
  });

  return {
    name: "get_product_facts",
    description:
      "Get enriched product facts, feelings, and proof data for a specific product. Returns the Fact-Feel-Proof structured data from the Semantic Engine, including materials, dimensions, specifications, and verified claims.",
    inputSchema: jsonSchema as Tool["inputSchema"],
  };
}

export async function handleGetProductFacts(
  args: unknown,
  config: MCPServerConfig,
  dataProvider: CatalogDataProvider | null
): Promise<ToolResult> {
  const parseResult = GetProductFactsInputSchema.safeParse(args);
  if (!parseResult.success) {
    return makeError("Invalid input parameters", parseResult.error.issues);
  }

  const input: GetProductFactsInput = parseResult.data;

  if (!dataProvider?.fetchSingleProduct) {
    return makeError("Product fetch not available for this merchant");
  }

  try {
    const product = await dataProvider.fetchSingleProduct(input.merchant_domain, input.product_id);

    if (!product) {
      return makeError("Product not found", { product_id: input.product_id });
    }

    // Extract agentic enrichment metafields
    const enrichmentMetafields = product.metafields.filter(
      (mf) => mf.namespace === "agentic_commerce" || mf.namespace === "ai_enrichment"
    );

    // Build structured response from metafields and product data
    const factsData: Record<string, string> = {};
    for (const mf of enrichmentMetafields) {
      factsData[`${mf.namespace}.${mf.key}`] = mf.value;
    }

    const response = {
      "ucp.version": "2026-01-11",
      product_id: product.id,
      title: product.title,
      description: product.description,
      product_type: product.productType || null,
      vendor: product.vendor || null,
      tags: product.tags,
      enrichment: factsData,
      variants: product.variants.map((v) => ({
        id: v.id,
        title: v.title,
        price: v.price,
        sku: v.sku,
        barcode: v.barcode,
        available: v.inventoryQuantity !== null ? v.inventoryQuantity > 0 : null,
      })),
      metadata: {
        source: config.serverName ?? "agentic-catalog-server",
        timestamp: new Date().toISOString(),
        metafield_count: enrichmentMetafields.length,
      },
    };

    logger.info(
      { productId: input.product_id, metafields: enrichmentMetafields.length },
      "[MCP] get_product_facts completed"
    );

    return makeSuccess(response);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error occurred";
    logger.error({ error: errorMessage, productId: input.product_id }, "[MCP] get_product_facts failed");
    return makeError("Failed to get product facts", sanitizeErrorDetails(errorMessage));
  }
}
