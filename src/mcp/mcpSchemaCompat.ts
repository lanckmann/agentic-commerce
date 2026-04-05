/**
 * MCP SDK Schema Compatibility Layer
 * ─────────────────────────────────────────────────────────
 * Isolates type assertions needed due to Zod v3/v4 incompatibility
 * between the MCP SDK's AnyObjectSchema and the Zod schemas exported
 * from @modelcontextprotocol/sdk/types.js.
 *
 * WHY THIS EXISTS:
 * The MCP SDK v1.x uses `AnyObjectSchema` from zod-compat which expects
 * Zod v4 object schemas. However, the request schemas (ListToolsRequestSchema,
 * CallToolRequestSchema, etc.) are Zod v3 schemas. TypeScript rejects the
 * type mismatch, requiring `as unknown as AnyObjectSchema` everywhere.
 *
 * This module centralizes those assertions into typed wrapper functions with
 * runtime validation, so the rest of the codebase stays assertion-free.
 *
 * UPGRADE PATH:
 * When @modelcontextprotocol/sdk upgrades to Zod v4 natively, or exports
 * compatible schema types, delete this file and use the schemas directly.
 * Track: https://github.com/modelcontextprotocol/sdk/issues
 */

import type { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { AnyObjectSchema } from "@modelcontextprotocol/sdk/server/zod-compat.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
  type CallToolRequest,
} from "@modelcontextprotocol/sdk/types.js";

// ─── Schema Casting ─────────────────────────────────────────────────────────

/**
 * Safely cast a Zod v3 request schema to AnyObjectSchema.
 * Includes a runtime shape check to catch SDK breaking changes early.
 */
function asCompatSchema<T>(schema: T, name: string): AnyObjectSchema {
  // Runtime validation: ensure the schema has a parse method (Zod-like)
  if (
    !schema ||
    typeof schema !== "object" ||
    !("parse" in schema) ||
    typeof (schema as Record<string, unknown>).parse !== "function"
  ) {
    throw new Error(
      `[MCPSchemaCompat] ${name} is not a valid Zod schema. ` +
        `MCP SDK may have changed its schema format. Check for SDK updates.`
    );
  }
  return schema as unknown as AnyObjectSchema;
}

// Pre-cast schemas (validated once at module load)
export const ListToolsSchema = asCompatSchema(ListToolsRequestSchema, "ListToolsRequestSchema");
export const CallToolSchema = asCompatSchema(CallToolRequestSchema, "CallToolRequestSchema");
export const ListResourcesSchema = asCompatSchema(ListResourcesRequestSchema, "ListResourcesRequestSchema");
export const ReadResourceSchema = asCompatSchema(ReadResourceRequestSchema, "ReadResourceRequestSchema");

// ─── Typed Handler Registration ─────────────────────────────────────────────

/**
 * Register a ListTools handler on the MCP server.
 */
export function onListTools(
  server: Server,
  handler: () => Promise<{ tools: Array<Record<string, unknown>> }>
): void {
  server.setRequestHandler(ListToolsSchema, handler);
}

/**
 * Register a CallTool handler on the MCP server.
 */
export function onCallTool(
  server: Server,
  handler: (request: CallToolRequest) => Promise<{
    content: Array<{ type: string; text: string }>;
    isError?: boolean;
  }>
): void {
  server.setRequestHandler(CallToolSchema, handler as Parameters<typeof server.setRequestHandler>[1]);
}

/**
 * Register a ListResources handler on the MCP server.
 */
export function onListResources(
  server: Server,
  handler: () => Promise<{
    resources: Array<{
      uri: string;
      name: string;
      description: string;
      mimeType: string;
    }>;
  }>
): void {
  server.setRequestHandler(ListResourcesSchema, handler);
}

/**
 * Register a ReadResource handler on the MCP server.
 */
export function onReadResource(
  server: Server,
  handler: (request: { params: { uri: string } }) => Promise<{
    contents: Array<{
      uri: string;
      mimeType: string;
      text: string;
    }>;
  }>
): void {
  server.setRequestHandler(ReadResourceSchema, handler as Parameters<typeof server.setRequestHandler>[1]);
}
