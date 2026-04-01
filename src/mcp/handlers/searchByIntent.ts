/**
 * Search By Intent Handler
 * Single Responsibility: Handle search_by_intent MCP tool
 */

import { Tool } from "@modelcontextprotocol/sdk/types.js";
import { zodToJsonSchema } from "zod-to-json-schema";

import {
  SearchByIntentInputSchema,
  SearchByIntentInput,
} from "../../schemas/mcp.schemas.js";
import { UCPCatalogItem, UCPSearchResponse } from "../../types/ucp.types.js";
import {
  CatalogDataProvider,
  MCPServerConfig,
  UTM_PARAMS,
  sanitizeErrorDetails,
  mapSemanticOutputToUCP,
} from "../ucpMappers.js";
import { logger } from "../../utils/logger.js";
import { ToolResult, makeError, makeSuccess } from "./types.js";
import { handleSearchCatalog } from "./searchCatalog.js";

export function getSearchByIntentTool(): Tool {
  const jsonSchema = zodToJsonSchema(SearchByIntentInputSchema, {
    $refStrategy: "none",
  });

  return {
    name: "search_by_intent",
    description:
      "Search products by customer intent using semantic understanding. Unlike search_catalog which matches keywords, this tool interprets the customer's goal (e.g., 'a gift for my dad who likes hiking') and returns the most relevant products.",
    inputSchema: jsonSchema as Tool["inputSchema"],
  };
}

export async function handleSearchByIntent(
  args: unknown,
  config: MCPServerConfig,
  dataProvider: CatalogDataProvider | null
): Promise<ToolResult> {
  const parseResult = SearchByIntentInputSchema.safeParse(args);
  if (!parseResult.success) {
    return makeError("Invalid input parameters", parseResult.error.issues);
  }

  const input: SearchByIntentInput = parseResult.data;

  if (!dataProvider?.searchByIntent) {
    // Fallback to regular search if semantic search not available
    if (!dataProvider) {
      return makeError("Catalog data provider not configured");
    }
    logger.info({ intent: input.intent }, "[MCP] search_by_intent falling back to keyword search");
    return handleSearchCatalog(
      { merchant_domain: input.merchant_domain, query: input.intent, max_results: input.max_results, currency: input.currency },
      config,
      dataProvider
    );
  }

  try {
    const productsWithPrice = await dataProvider.searchByIntent(
      input.merchant_domain,
      input.intent,
      input.max_results ?? 5
    );

    const ucpItems: UCPCatalogItem[] = productsWithPrice.map((product) => {
      const productUrl = dataProvider.getProductUrl(input.merchant_domain, product.productId);
      return mapSemanticOutputToUCP(
        product.semanticOutput,
        product.productId,
        productUrl,
        input.currency ?? config.defaultCurrency ?? "USD",
        product.rawPrice,
        product.barcode
      );
    });

    const response: UCPSearchResponse = {
      items: ucpItems,
      total_count: ucpItems.length,
      query: input.intent,
      metadata: {
        source: config.serverName ?? "agentic-catalog-server",
        timestamp: new Date().toISOString(),
        attribution: { ...UTM_PARAMS },
      },
    };

    logger.info(
      { intent: input.intent, results: ucpItems.length, merchant: input.merchant_domain },
      "[MCP] search_by_intent completed"
    );

    return makeSuccess(response);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error occurred";
    logger.error({ error: errorMessage, intent: input.intent }, "[MCP] search_by_intent failed");
    return makeError("Failed to search by intent", sanitizeErrorDetails(errorMessage));
  }
}
