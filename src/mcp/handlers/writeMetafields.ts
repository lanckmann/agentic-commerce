/**
 * Write Metafields Handler
 * Single Responsibility: Handle write_metafields MCP tool
 */

import { Tool } from "@modelcontextprotocol/sdk/types.js";
import { zodToJsonSchema } from "zod-to-json-schema";

import {
  WriteMetafieldsInputSchema,
  WriteMetafieldsInput,
} from "../../schemas/mcp.schemas.js";
import {
  CatalogDataProvider,
  MCPServerConfig,
  sanitizeErrorDetails,
} from "../ucpMappers.js";
import { logger } from "../../utils/logger.js";
import { ToolResult, makeError, makeSuccess } from "./types.js";

export function getWriteMetafieldsTool(): Tool {
  const jsonSchema = zodToJsonSchema(WriteMetafieldsInputSchema, {
    $refStrategy: "none",
  });

  return {
    name: "write_metafields",
    description:
      "Write metafields to a Shopify product. Only allowed namespaces: agentic_commerce, ai_enrichment, custom. Useful for storing AI-generated enrichment data, agent notes, or custom attributes.",
    inputSchema: jsonSchema as Tool["inputSchema"],
  };
}

export async function handleWriteMetafields(
  args: unknown,
  config: MCPServerConfig,
  dataProvider: CatalogDataProvider | null
): Promise<ToolResult> {
  const parseResult = WriteMetafieldsInputSchema.safeParse(args);
  if (!parseResult.success) {
    return makeError("Invalid input parameters", parseResult.error.issues);
  }

  const input: WriteMetafieldsInput = parseResult.data;

  if (!dataProvider?.writeProductMetafields) {
    return makeError("Metafield writing not available for this merchant");
  }

  try {
    const metafieldInputs = input.metafields.map((mf) => ({
      namespace: mf.namespace,
      key: mf.key,
      value: mf.value,
      type: mf.type,
      ownerId: input.product_id,
    }));

    const result = await dataProvider.writeProductMetafields(
      input.merchant_domain,
      metafieldInputs
    );

    if (!result.success) {
      logger.warn(
        { errors: result.errors, productId: input.product_id },
        "[MCP] write_metafields partial failure"
      );
      return makeError("Failed to write some metafields", { errors: result.errors });
    }

    const response = {
      "ucp.version": "2026-01-11",
      success: true,
      product_id: input.product_id,
      written: result.setMetafields.map((mf) => ({
        id: mf.id,
        namespace: mf.namespace,
        key: mf.key,
      })),
      count: result.setMetafields.length,
      metadata: {
        source: config.serverName ?? "agentic-catalog-server",
        timestamp: new Date().toISOString(),
      },
    };

    logger.info(
      { productId: input.product_id, count: result.setMetafields.length },
      "[MCP] write_metafields completed"
    );

    return makeSuccess(response);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error occurred";
    logger.error({ error: errorMessage, productId: input.product_id }, "[MCP] write_metafields failed");
    return makeError("Failed to write metafields", sanitizeErrorDetails(errorMessage));
  }
}
