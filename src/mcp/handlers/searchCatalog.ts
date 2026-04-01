/**
 * Search Catalog Handler
 * Single Responsibility: Handle search_catalog MCP tool
 */

import { Tool } from "@modelcontextprotocol/sdk/types.js";
import { zodToJsonSchema } from "zod-to-json-schema";

import {
  SearchCatalogInputSchema,
  SearchCatalogInput,
} from "../../schemas/mcp.schemas.js";
import { UCPCatalogItem, UCPSearchResponse, UCPRecommendationReason } from "../../types/ucp.types.js";
import {
  CatalogDataProvider,
  MCPServerConfig,
  UTM_PARAMS,
  sanitizeErrorDetails,
  mapSemanticOutputToUCP,
} from "../ucpMappers.js";
import { notifyAgentProductView } from "../../services/notificationService.js";
import { trackAiView } from "../../services/analyticsService.js";
import { recordRecommendationShown } from "../../services/recommendationAnalytics.js";
import { ServerAnalyticsEvents } from "../../lib/analytics.js";
import { getRecommendationEngine } from "../../services/recommendationEngine.js";
import { ToolResult, makeError, makeSuccess } from "./types.js";

export function getSearchCatalogTool(): Tool {
  const jsonSchema = zodToJsonSchema(SearchCatalogInputSchema, {
    $refStrategy: "none",
  });

  return {
    name: "search_catalog",
    description:
      "Search the product catalog using natural language. Returns UCP-compliant product data optimized for AI agent consumption. All product URLs include attribution tracking.",
    inputSchema: jsonSchema as Tool["inputSchema"],
  };
}

export async function handleSearchCatalog(
  args: unknown,
  config: MCPServerConfig,
  dataProvider: CatalogDataProvider | null
): Promise<ToolResult> {
  const parseResult = SearchCatalogInputSchema.safeParse(args);

  if (!parseResult.success) {
    return makeError("Invalid input parameters", parseResult.error.issues);
  }

  const input: SearchCatalogInput = parseResult.data;

  if (!dataProvider) {
    return makeError("Catalog data provider not configured");
  }

  const toolStartTime = Date.now();
  try {
    const productsWithPrice = await dataProvider.searchProducts(
      input.merchant_domain,
      input.query,
      input.max_results ?? 10
    );

    const ucpItems: UCPCatalogItem[] = [];

    for (const product of productsWithPrice) {
      const productUrl = dataProvider.getProductUrl(input.merchant_domain, product.productId);

      const ucpItem = mapSemanticOutputToUCP(
        product.semanticOutput,
        product.productId,
        productUrl,
        input.currency ?? config.defaultCurrency ?? "USD",
        product.rawPrice,
        product.barcode
      );

      if (input.price_min !== undefined && ucpItem.price.value < input.price_min) {
        continue;
      }
      if (input.price_max !== undefined && ucpItem.price.value > input.price_max) {
        continue;
      }

      ucpItems.push(ucpItem);
    }

    // Apply recommendation re-ranking with hybrid scoring
    const recoEngine = getRecommendationEngine();
    const reRankResult = await recoEngine.reRankResults(ucpItems);
    const reRankedItems = reRankResult.items;

    // Store product metadata for cold start scoring
    for (const item of ucpItems) {
      recoEngine.storeProductMeta(
        item.item_id,
        item.category,
        item.material,
        item.price?.value
      ).catch(() => { /* non-critical */ });
    }

    // Build recommendation reasons from explanations
    const recommendationReasons: UCPRecommendationReason[] = [];
    for (const item of reRankedItems) {
      const explanation = reRankResult.explanations.get(item.item_id);
      if (explanation) {
        recommendationReasons.push({
          item_id: item.item_id,
          reason: explanation.reason,
          humanReadable: explanation.humanReadable,
        });
      }
    }

    const response: UCPSearchResponse = {
      items: reRankedItems,
      total_count: reRankedItems.length,
      query: input.query,
      metadata: {
        source: config.serverName ?? "agentic-catalog-server",
        timestamp: new Date().toISOString(),
        attribution: { ...UTM_PARAMS },
        recommendation: {
          applied: true,
          ndcg10: reRankResult.metrics.ndcg10,
          diversity: reRankResult.metrics.diversity,
          coverage: reRankResult.metrics.coverage,
          explorationCount: reRankResult.explorationCount,
          coldStartPhase: reRankResult.coldStartPhase,
          recommendation_reasons: recommendationReasons,
        },
      },
    };

    // Fire-and-forget: notify merchant about AI agent product views
    if (ucpItems.length > 0 && input.merchant_domain) {
      const agentId = (input as Record<string, unknown>).agent_id as string || "unknown-agent";
      const firstProduct = ucpItems[0];
      notifyAgentProductView(
        input.merchant_domain,
        agentId,
        firstProduct.title,
        firstProduct.item_id
      ).catch(() => { /* non-critical */ });

      // Track AI funnel: view stage
      trackAiView(input.merchant_domain, agentId, firstProduct.item_id).catch(() => { /* non-critical */ });

      // Track recommendation feedback: shown event
      recordRecommendationShown({
        agentId,
        merchantDomain: input.merchant_domain,
        productIds: ucpItems.map((item) => item.item_id),
        query: input.query,
        timestamp: new Date().toISOString(),
      }).catch(() => { /* non-critical */ });

      // PostHog: Track MCP tool called
      ServerAnalyticsEvents.mcpToolCalled(
        input.merchant_domain,
        "search_catalog",
        Date.now() - toolStartTime,
        true,
        undefined,
        agentId
      );
    }

    return makeSuccess(response);
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error occurred";

    // PostHog: Track MCP tool error
    if (input.merchant_domain) {
      ServerAnalyticsEvents.mcpToolCalled(
        input.merchant_domain,
        "search_catalog",
        Date.now() - toolStartTime,
        false,
        undefined,
        (input as Record<string, unknown>).agent_id as string || "unknown-agent"
      );
    }

    return makeError("Failed to search catalog", sanitizeErrorDetails(errorMessage));
  }
}
