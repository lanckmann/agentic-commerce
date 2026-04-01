/**
 * Get Order Status Handler
 * Single Responsibility: Handle get_order_status MCP tool
 */

import { Tool } from "@modelcontextprotocol/sdk/types.js";
import { zodToJsonSchema } from "zod-to-json-schema";

import {
  GetOrderStatusInputSchema,
  GetOrderStatusInput,
} from "../../schemas/mcp.schemas.js";
import {
  CatalogDataProvider,
  MCPServerConfig,
  sanitizeErrorDetails,
} from "../ucpMappers.js";
import { logger } from "../../utils/logger.js";
import { ToolResult, makeError, makeSuccess } from "./types.js";

export function getGetOrderStatusTool(): Tool {
  const jsonSchema = zodToJsonSchema(GetOrderStatusInputSchema, {
    $refStrategy: "none",
  });

  return {
    name: "get_order_status",
    description:
      "Check the status of an existing order. Returns financial status, fulfillment status, tracking information, and line item details.",
    inputSchema: jsonSchema as Tool["inputSchema"],
  };
}

export async function handleGetOrderStatus(
  args: unknown,
  config: MCPServerConfig,
  dataProvider: CatalogDataProvider | null
): Promise<ToolResult> {
  const parseResult = GetOrderStatusInputSchema.safeParse(args);
  if (!parseResult.success) {
    return makeError("Invalid input parameters", parseResult.error.issues);
  }

  const input: GetOrderStatusInput = parseResult.data;

  if (!dataProvider?.getOrderStatus) {
    return makeError("Order status lookup not available for this merchant");
  }

  try {
    const order = await dataProvider.getOrderStatus(input.merchant_domain, input.order_id);

    if (!order) {
      return makeError("Order not found", { order_id: input.order_id });
    }

    const response = {
      "ucp.version": "2026-01-11",
      order_id: order.order_id,
      order_name: order.order_name,
      status: order.status,
      financial_status: order.financial_status,
      fulfillment_status: order.fulfillment_status,
      created_at: order.created_at,
      total: {
        value: parseFloat(order.total.amount),
        priceCurrency: order.total.currencyCode,
      },
      line_items: order.line_items,
      tracking: order.tracking || null,
      order_confirmation_url: order.status_page_url || null,
      metadata: {
        source: config.serverName ?? "agentic-catalog-server",
        timestamp: new Date().toISOString(),
      },
    };

    logger.info(
      { orderId: input.order_id, status: order.status },
      "[MCP] get_order_status completed"
    );

    return makeSuccess(response);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error occurred";
    logger.error({ error: errorMessage, orderId: input.order_id }, "[MCP] get_order_status failed");
    return makeError("Failed to get order status", sanitizeErrorDetails(errorMessage));
  }
}
