/**
 * Shared types for MCP handlers
 * Single Responsibility: Type definitions for handler dependencies and results
 */

import { Tool } from "@modelcontextprotocol/sdk/types.js";
import {
  CatalogDataProvider,
  CheckoutProvider,
  MCPServerConfig,
} from "../ucpMappers.js";

export type ToolResult = {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
};

export interface HandlerDependencies {
  config: MCPServerConfig;
  dataProvider: CatalogDataProvider | null;
  checkoutProvider: CheckoutProvider | null;
}

export function makeError(error: string, details?: unknown): ToolResult {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify({ error, ...(details !== undefined ? { details } : {}) }),
      },
    ],
    isError: true,
  };
}

export function makeSuccess(data: unknown): ToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
  };
}

export type { Tool, MCPServerConfig, CatalogDataProvider, CheckoutProvider };
