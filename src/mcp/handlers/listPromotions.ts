/**
 * List Promotions Handler
 * Single Responsibility: Handle list_active_promotions MCP tool
 */

import { Tool } from "@modelcontextprotocol/sdk/types.js";

import { ListActivePromotionsInputSchema, ListActivePromotionsInput } from "../../schemas/mcp.schemas.js";
import {
  CatalogDataProvider,
  MCPServerConfig,
  ActivePromotion,
  sanitizeErrorDetails,
} from "../ucpMappers.js";
import { ToolResult, makeError, makeSuccess } from "./types.js";

export function getListActivePromotionsTool(): Tool {
  return {
    name: "list_active_promotions",
    description:
      "Retrieve a list of currently active public discount codes and promotions that the AI agent can offer to the user to close a sale.",
    inputSchema: {
      type: "object",
      properties: {
        merchant_domain: {
          type: "string",
          description: "The Shopify store domain (e.g., mystore.myshopify.com)",
        },
      },
      required: ["merchant_domain"],
    },
  };
}

export async function handleListActivePromotions(
  args: unknown,
  config: MCPServerConfig,
  dataProvider: CatalogDataProvider | null
): Promise<ToolResult> {
  const parseResult = ListActivePromotionsInputSchema.safeParse(args);

  if (!parseResult.success) {
    return makeError("Invalid input parameters", parseResult.error.issues);
  }

  const input: ListActivePromotionsInput = parseResult.data;

  if (!dataProvider?.getActivePromotions) {
    return makeSuccess({
      promotions: [],
      message: "Promotions discovery not configured for this merchant",
    });
  }

  try {
    const promotions = await dataProvider.getActivePromotions(input.merchant_domain);

    const response = {
      "ucp.version": "2026-01-11",
      promotions: promotions.map((promo: ActivePromotion) => ({
        code: promo.code,
        description: promo.description,
        value: promo.value,
        applicable: true,
      })),
      metadata: {
        source: config.serverName ?? "agentic-catalog-server",
        timestamp: new Date().toISOString(),
        count: promotions.length,
      },
    };

    return makeSuccess(response);
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error occurred";

    return makeError("Failed to retrieve promotions", sanitizeErrorDetails(errorMessage));
  }
}
