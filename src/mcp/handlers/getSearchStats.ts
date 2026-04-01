/**
 * Get Search Stats Handler
 * Single Responsibility: Handle get_search_stats MCP tool
 */

import { Tool } from "@modelcontextprotocol/sdk/types.js";
import { zodToJsonSchema } from "zod-to-json-schema";

import {
  GetSearchStatsInputSchema,
  GetSearchStatsInput,
} from "../../schemas/mcp.schemas.js";
import { MCPServerConfig, sanitizeErrorDetails } from "../ucpMappers.js";
import { logger } from "../../utils/logger.js";
import { withSpan } from "../../lib/telemetry.js";
import { getRedisSearchService } from "../../services/redisSearchService.js";
import { getReindexStatus } from "../../services/searchReindexService.js";
import { ToolResult, makeError, makeSuccess } from "./types.js";

export function getSearchStatsTool(): Tool {
  const jsonSchema = zodToJsonSchema(GetSearchStatsInputSchema, {
    $refStrategy: "none",
  });

  return {
    name: "get_search_stats",
    description:
      "Get statistics about the search index including document count, index size, and availability status.",
    inputSchema: jsonSchema as Tool["inputSchema"],
  };
}

export async function handleGetSearchStats(
  input: GetSearchStatsInput,
  config: MCPServerConfig
): Promise<ToolResult> {
  return withSpan("mcp.get_search_stats", async () => {
    try {
      logger.info("[MCP] get_search_stats called");

      const searchService = getRedisSearchService();
      const stats = await searchService.getStats();

      // Check for any running reindex jobs
      let reindexStatus = null;
      if (input.merchant_domain) {
        reindexStatus = getReindexStatus(input.merchant_domain);
      }

      const response = {
        search_index: {
          name: stats.indexName,
          is_available: stats.isAvailable,
          num_documents: stats.numDocs,
          num_terms: stats.numTerms,
          index_size_bytes: stats.indexSize,
        },
        reindex_status: reindexStatus,
        metadata: {
          source: config.serverName ?? "agentic-catalog-server",
          timestamp: new Date().toISOString(),
        },
      };

      logger.info(
        { isAvailable: stats.isAvailable, numDocs: stats.numDocs },
        "[MCP] get_search_stats completed"
      );

      return makeSuccess(response);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error occurred";
      logger.error({ error: errorMessage }, "[MCP] get_search_stats failed");
      return makeError("Failed to get search stats", sanitizeErrorDetails(errorMessage));
    }
  });
}
