/**
 * Get Shipping Policy Handler
 * Single Responsibility: Handle get_shipping_policy MCP tool
 */

import { Tool } from "@modelcontextprotocol/sdk/types.js";
import { zodToJsonSchema } from "zod-to-json-schema";

import {
  GetShippingPolicyInputSchema,
  GetShippingPolicyInput,
} from "../../schemas/mcp.schemas.js";
import {
  CatalogDataProvider,
  MCPServerConfig,
  sanitizeErrorDetails,
} from "../ucpMappers.js";
import { logger } from "../../utils/logger.js";
import { ToolResult, makeError, makeSuccess } from "./types.js";

export function getGetShippingPolicyTool(): Tool {
  const jsonSchema = zodToJsonSchema(GetShippingPolicyInputSchema, {
    $refStrategy: "none",
  });

  return {
    name: "get_shipping_policy",
    description:
      "Get the merchant's shipping policy including free shipping thresholds, estimated delivery times, carriers, and international availability.",
    inputSchema: jsonSchema as Tool["inputSchema"],
  };
}

export async function handleGetShippingPolicy(
  args: unknown,
  config: MCPServerConfig,
  dataProvider: CatalogDataProvider | null
): Promise<ToolResult> {
  const parseResult = GetShippingPolicyInputSchema.safeParse(args);
  if (!parseResult.success) {
    return makeError("Invalid input parameters", parseResult.error.issues);
  }

  const input: GetShippingPolicyInput = parseResult.data;

  if (!dataProvider?.getShippingPolicy) {
    return makeError("Shipping policy not available for this merchant");
  }

  try {
    const policy = await dataProvider.getShippingPolicy(
      input.merchant_domain,
      input.product_id
    );

    if (!policy) {
      return makeSuccess({
        "ucp.version": "2026-01-11",
        shipping_policy: null,
        message: "No shipping policy information available",
        metadata: {
          source: config.serverName ?? "agentic-catalog-server",
          timestamp: new Date().toISOString(),
        },
      });
    }

    const response = {
      "ucp.version": "2026-01-11",
      shipping_policy: {
        free_shipping_threshold: policy.free_shipping_threshold,
        estimated_delivery: policy.estimated_delivery_days
          ? { min_days: policy.estimated_delivery_days.min, max_days: policy.estimated_delivery_days.max }
          : null,
        shipping_cost: policy.shipping_cost,
        international_available: policy.international_available,
        carriers: policy.carriers,
        restrictions: policy.restrictions,
      },
      metadata: {
        source: config.serverName ?? "agentic-catalog-server",
        timestamp: new Date().toISOString(),
      },
    };

    logger.info(
      { merchant: input.merchant_domain },
      "[MCP] get_shipping_policy completed"
    );

    return makeSuccess(response);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error occurred";
    logger.error({ error: errorMessage }, "[MCP] get_shipping_policy failed");
    return makeError("Failed to get shipping policy", sanitizeErrorDetails(errorMessage));
  }
}
