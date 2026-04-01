/**
 * Get Return Policy Handler
 * Single Responsibility: Handle get_return_policy MCP tool
 */

import { Tool } from "@modelcontextprotocol/sdk/types.js";
import { zodToJsonSchema } from "zod-to-json-schema";

import {
  GetReturnPolicyInputSchema,
  GetReturnPolicyInput,
} from "../../schemas/mcp.schemas.js";
import {
  CatalogDataProvider,
  MCPServerConfig,
  sanitizeErrorDetails,
  mapReturnPolicyToUCP,
} from "../ucpMappers.js";
import { logger } from "../../utils/logger.js";
import { ToolResult, makeError, makeSuccess } from "./types.js";

export function getGetReturnPolicyTool(): Tool {
  const jsonSchema = zodToJsonSchema(GetReturnPolicyInputSchema, {
    $refStrategy: "none",
  });

  return {
    name: "get_return_policy",
    description:
      "Get the merchant's return policy in UCP format including return window, refund type, shipping responsibility, restocking fees, and applicable country.",
    inputSchema: jsonSchema as Tool["inputSchema"],
  };
}

export async function handleGetReturnPolicy(
  args: unknown,
  config: MCPServerConfig,
  dataProvider: CatalogDataProvider | null
): Promise<ToolResult> {
  const parseResult = GetReturnPolicyInputSchema.safeParse(args);
  if (!parseResult.success) {
    return makeError("Invalid input parameters", parseResult.error.issues);
  }

  const input: GetReturnPolicyInput = parseResult.data;

  if (!dataProvider?.getReturnPolicy) {
    return makeError("Return policy not available for this merchant");
  }

  try {
    const policy = await dataProvider.getReturnPolicy(
      input.merchant_domain,
      input.product_id
    );

    if (!policy) {
      return makeSuccess({
        "ucp.version": "2026-01-11",
        return_policy: null,
        message: "No return policy information available",
        metadata: {
          source: config.serverName ?? "agentic-catalog-server",
          timestamp: new Date().toISOString(),
        },
      });
    }

    // Map to UCP format using existing mapper
    const returnPolicyInput = {
      returnWindowDays: policy.return_window_days ?? ("MISSING_DATA" as const),
      refundType: policy.refund_type ?? ("MISSING_DATA" as const),
      conditionsRequired: policy.conditions_required.length > 0 ? policy.conditions_required : ("MISSING_DATA" as const),
      returnShippingPaidBy: policy.return_shipping_paid_by ?? ("MISSING_DATA" as const),
      restockingFeePercent: policy.restocking_fee_percent ?? ("MISSING_DATA" as const),
      nonReturnableItems: policy.non_returnable_items.length > 0 ? policy.non_returnable_items : ("MISSING_DATA" as const),
      applicableCountryIso: policy.applicable_country_iso ?? ("MISSING_DATA" as const),
    };

    const ucpPolicy = mapReturnPolicyToUCP(returnPolicyInput);

    const response = {
      "ucp.version": "2026-01-11",
      return_policy: ucpPolicy || null,
      raw_policy: {
        return_window_days: policy.return_window_days,
        refund_type: policy.refund_type,
        return_shipping_paid_by: policy.return_shipping_paid_by,
        restocking_fee_percent: policy.restocking_fee_percent,
        non_returnable_items: policy.non_returnable_items,
        applicable_country: policy.applicable_country_iso,
      },
      metadata: {
        source: config.serverName ?? "agentic-catalog-server",
        timestamp: new Date().toISOString(),
      },
    };

    logger.info(
      { merchant: input.merchant_domain },
      "[MCP] get_return_policy completed"
    );

    return makeSuccess(response);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error occurred";
    logger.error({ error: errorMessage }, "[MCP] get_return_policy failed");
    return makeError("Failed to get return policy", sanitizeErrorDetails(errorMessage));
  }
}
