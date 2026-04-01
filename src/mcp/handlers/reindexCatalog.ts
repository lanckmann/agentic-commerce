/**
 * Reindex Catalog Handler
 * Single Responsibility: Handle reindex_catalog MCP tool
 */

import { Tool } from "@modelcontextprotocol/sdk/types.js";
import { zodToJsonSchema } from "zod-to-json-schema";

import {
  ReindexCatalogInputSchema,
  ReindexCatalogInput,
} from "../../schemas/mcp.schemas.js";
import { MCPServerConfig, sanitizeErrorDetails } from "../ucpMappers.js";
import { logger } from "../../utils/logger.js";
import { withSpan } from "../../lib/telemetry.js";
import { reindexMerchantCatalog, getReindexStatus } from "../../services/searchReindexService.js";
import { ToolResult, makeError, makeSuccess } from "./types.js";

export function getReindexCatalogTool(): Tool {
  const jsonSchema = zodToJsonSchema(ReindexCatalogInputSchema, {
    $refStrategy: "none",
  });

  return {
    name: "reindex_catalog",
    description:
      "Trigger a full reindexation of the product catalog for search. This rebuilds the RediSearch index with all products from Shopify. Use when search results are stale or after bulk product updates.",
    inputSchema: jsonSchema as Tool["inputSchema"],
  };
}

export async function handleReindexCatalog(
  input: ReindexCatalogInput,
  config: MCPServerConfig
): Promise<ToolResult> {
  return withSpan("mcp.reindex_catalog", async () => {
    try {
      logger.info(
        { merchant: input.merchant_domain, recreateIndex: input.recreate_index },
        "[MCP] reindex_catalog called"
      );

      // Check if reindex is already running
      const existingStatus = getReindexStatus(input.merchant_domain);
      if (existingStatus?.status === "running") {
        return makeSuccess({
          status: "already_running",
          message: "A reindex operation is already in progress for this merchant",
          progress: existingStatus,
        });
      }

      // Start the reindex
      const result = await reindexMerchantCatalog(input.merchant_domain, {
        recreateIndex: input.recreate_index,
      });

      logger.info(
        {
          merchant: input.merchant_domain,
          indexed: result.indexed,
          failed: result.failed,
          durationMs: result.durationMs,
        },
        "[MCP] reindex_catalog completed"
      );

      return makeSuccess({
        status: "completed",
        result: {
          merchant_domain: result.merchantDomain,
          total_products: result.totalProducts,
          indexed: result.indexed,
          failed: result.failed,
          duration_ms: result.durationMs,
          products_per_second: result.productsPerSecond,
          started_at: result.startedAt,
          completed_at: result.completedAt,
        },
        metadata: {
          source: config.serverName ?? "agentic-catalog-server",
          timestamp: new Date().toISOString(),
        },
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error occurred";
      logger.error({ error: errorMessage }, "[MCP] reindex_catalog failed");
      return makeError("Failed to reindex catalog", sanitizeErrorDetails(errorMessage));
    }
  });
}
