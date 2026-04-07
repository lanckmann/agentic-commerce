/**
 * MCP Server Configuration Module
 * Handles MCP SDK Server setup: tools registration, capabilities, request handlers
 * Single Responsibility: MCP protocol configuration
 */

import type { Express } from "express";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { CallToolRequest } from "@modelcontextprotocol/sdk/types.js";
import {
  onListTools,
  onCallTool,
  onListResources,
  onReadResource,
} from "./mcpSchemaCompat.js";

import { withSpan } from "../lib/telemetry.js";
import { recordMcpToolLatency, recordMcpRequest, recordCheckoutAttempt } from "../services/sloService.js";
import { NotFoundError } from "../errors/index.js";
import { ShopifyClient } from "../shopifyClient.js";
import { createExpressApp } from "../app.js";
import { createTransportManager } from "./mcpTransport.js";
import { setupAllRoutes } from "../routes/index.js";
import { logger } from "../utils/logger.js";
import {
  MCPServerConfig,
  CatalogDataProvider,
  CheckoutProvider,
} from "./ucpMappers.js";
import {
  getSearchCatalogTool,
  getCreateCheckoutSessionTool,
  getCompleteCheckoutTool,
  getListActivePromotionsTool,
  getReindexCatalogTool,
  getSearchStatsTool,
  handleSearchCatalog,
  handleCreateCheckoutSession,
  handleCompleteCheckout,
  handleListActivePromotions,
  handleReindexCatalog,
  handleGetSearchStats,
  getSearchByIntentTool,
  handleSearchByIntent,
  getGetProductFactsTool,
  handleGetProductFacts,
  getGetOrderStatusTool,
  handleGetOrderStatus,
  getWriteMetafieldsTool,
  handleWriteMetafields,
  getGetShippingPolicyTool,
  handleGetShippingPolicy,
  getGetReturnPolicyTool,
  handleGetReturnPolicy,
} from "./mcpToolHandlers.js";

// ─── UCP Capabilities Manifest ────────────────────────────────────────────

export const UCP_CAPABILITIES_MANIFEST = {
  "ucp.version": "2026-01-11",
  capabilities: [
    "dev.ucp.shopping.catalog",
    "dev.ucp.shopping.checkout",
    "dev.ucp.common.identity_linking",
    "dev.ucp.shopping.order",
  ],
  extensions: [
    "dev.ucp.shopping.fulfillment",
    "dev.ucp.shopping.ap2_mandate",
    "dev.ucp.shopping.discount",
    "dev.ucp.shopping.subscription",
  ],
};

// ─── MCP Catalog Server Class ─────────────────────────────────────────────

export class MCPCatalogServer {
  private readonly server: Server;
  private readonly config: MCPServerConfig;
  private dataProvider: CatalogDataProvider | null = null;
  private checkoutProvider: CheckoutProvider | null = null;
  public shopifyClient: ShopifyClient | null = null;

  constructor(config: MCPServerConfig) {
    this.config = config;

    this.server = new Server(
      {
        name: config.serverName ?? "agentic-catalog-server",
        version: config.serverVersion ?? "1.0.0",
      },
      {
        capabilities: {
          tools: {},
          resources: {},
        },
      }
    );

    this.setupHandlers(this.server);
  }

  getConfig(): MCPServerConfig {
    return this.config;
  }

  getServer(): Server {
    return this.server;
  }

  /**
   * Create a fresh MCP Server instance for a single SSE session.
   * Each client gets its own Server so concurrent connections don't
   * evict each other (SDK limitation: Server.connect replaces the
   * previous transport).
   */
  createSessionServer(): Server {
    const session = new Server(
      {
        name: this.config.serverName ?? "agentic-catalog-server",
        version: this.config.serverVersion ?? "1.0.0",
      },
      {
        capabilities: {
          tools: {},
          resources: {},
        },
      }
    );
    this.setupHandlers(session);
    return session;
  }

  setDataProvider(provider: CatalogDataProvider): void {
    this.dataProvider = provider;
  }

  getDataProvider(): CatalogDataProvider | null {
    return this.dataProvider;
  }

  setCheckoutProvider(provider: CheckoutProvider): void {
    this.checkoutProvider = provider;
  }

  /**
   * Create a fully configured Express app with security middlewares,
   * MCP transport routes (SSE + message), and all application routes.
   */
  start(): Express {
    // 1. Create Express app with full security stack (Helmet, CORS, CSRF, rate limiting, etc.)
    const app = createExpressApp();

    // 2. Setup MCP transport routes (SSE and message endpoints)
    const transportManager = createTransportManager();
    transportManager.setupSSERoute(app, (_sessionId) => this.createSessionServer());
    transportManager.setupMessageRoute(app);

    // 3. Setup all application routes (health, feeds, webhooks, admin, etc.)
    setupAllRoutes(app, {
      config: this.config,
      dataProvider: this.dataProvider,
    });

    logger.info({ serverName: this.config.serverName }, "[MCPCatalogServer] Express app started with full middleware stack");

    return app;
  }

  getCheckoutProvider(): CheckoutProvider | null {
    return this.checkoutProvider;
  }

  private setupHandlers(server: Server): void {
    onListTools(server, async () => ({
      tools: [
        getSearchCatalogTool(),
        getCreateCheckoutSessionTool(),
        getCompleteCheckoutTool(),
        getListActivePromotionsTool(),
        getReindexCatalogTool(),
        getSearchStatsTool(),
        getSearchByIntentTool(),
        getGetProductFactsTool(),
        getGetOrderStatusTool(),
        getWriteMetafieldsTool(),
        getGetShippingPolicyTool(),
        getGetReturnPolicyTool(),
      ],
    }));

    onCallTool(server, async (request: CallToolRequest) => {
      const toolName = request.params.name;
      const start = Date.now();

      const dispatch = async () => {
        if (toolName === "search_catalog") {
          return withSpan(`mcp.tool.${toolName}`, () =>
            handleSearchCatalog(request.params.arguments, this.config, this.dataProvider),
            { 'mcp.tool': toolName });
        }

        if (toolName === "create_checkout_session") {
          return withSpan(`mcp.tool.${toolName}`, () =>
            handleCreateCheckoutSession(request.params.arguments, this.config, this.checkoutProvider),
            { 'mcp.tool': toolName });
        }

        if (toolName === "complete_checkout") {
          return withSpan(`mcp.tool.${toolName}`, () =>
            handleCompleteCheckout(request.params.arguments, this.config, this.checkoutProvider),
            { 'mcp.tool': toolName });
        }

        if (toolName === "list_active_promotions") {
          return withSpan(`mcp.tool.${toolName}`, () =>
            handleListActivePromotions(request.params.arguments, this.config, this.dataProvider),
            { 'mcp.tool': toolName });
        }

        if (toolName === "reindex_catalog") {
          return withSpan(`mcp.tool.${toolName}`, () =>
            handleReindexCatalog(request.params.arguments as { merchant_domain: string; recreate_index: boolean }, this.config),
            { 'mcp.tool': toolName });
        }

        if (toolName === "get_search_stats") {
          return withSpan(`mcp.tool.${toolName}`, () =>
            handleGetSearchStats(request.params.arguments as { merchant_domain?: string }, this.config),
            { 'mcp.tool': toolName });
        }

        if (toolName === "search_by_intent") {
          return withSpan(`mcp.tool.${toolName}`, () =>
            handleSearchByIntent(request.params.arguments, this.config, this.dataProvider),
            { 'mcp.tool': toolName });
        }

        if (toolName === "get_product_facts") {
          return withSpan(`mcp.tool.${toolName}`, () =>
            handleGetProductFacts(request.params.arguments, this.config, this.dataProvider),
            { 'mcp.tool': toolName });
        }

        if (toolName === "get_order_status") {
          return withSpan(`mcp.tool.${toolName}`, () =>
            handleGetOrderStatus(request.params.arguments, this.config, this.dataProvider),
            { 'mcp.tool': toolName });
        }

        if (toolName === "write_metafields") {
          return withSpan(`mcp.tool.${toolName}`, () =>
            handleWriteMetafields(request.params.arguments, this.config, this.dataProvider),
            { 'mcp.tool': toolName });
        }

        if (toolName === "get_shipping_policy") {
          return withSpan(`mcp.tool.${toolName}`, () =>
            handleGetShippingPolicy(request.params.arguments, this.config, this.dataProvider),
            { 'mcp.tool': toolName });
        }

        if (toolName === "get_return_policy") {
          return withSpan(`mcp.tool.${toolName}`, () =>
            handleGetReturnPolicy(request.params.arguments, this.config, this.dataProvider),
            { 'mcp.tool': toolName });
        }

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                error: `Unknown tool: ${request.params.name}`,
              }),
            },
          ],
          isError: true,
        };
      };

      try {
        const result = await dispatch();
        const durationMs = Date.now() - start;

        recordMcpToolLatency(toolName, durationMs);
        recordMcpRequest(result.isError ? 500 : 200);

        if (toolName === "complete_checkout" || toolName === "create_checkout_session") {
          recordCheckoutAttempt(!result.isError);
        }

        return result;
      } catch (err) {
        const durationMs = Date.now() - start;
        recordMcpToolLatency(toolName, durationMs);
        recordMcpRequest(500);
        if (toolName === "complete_checkout" || toolName === "create_checkout_session") {
          recordCheckoutAttempt(false);
        }
        throw err;
      }
    });

    onListResources(server, async () => ({
      resources: [
        {
          uri: "ucp://capabilities",
          name: "UCP Capabilities Manifest",
          description:
            "Universal Commerce Protocol capabilities supported by this merchant",
          mimeType: "application/json",
        },
      ],
    }));

    onReadResource(server, async (request: { params: { uri: string } }) => {
      if (request.params.uri === "ucp://capabilities") {
        return {
          contents: [
            {
              uri: "ucp://capabilities",
              mimeType: "application/json",
              text: JSON.stringify(UCP_CAPABILITIES_MANIFEST, null, 2),
            },
          ],
        };
      }

      throw new NotFoundError(`Unknown resource: ${request.params.uri}`, { uri: request.params.uri });
    });
  }
}

// ─── Factory Function ─────────────────────────────────────────────────────

export function createMCPCatalogServer(config: MCPServerConfig): MCPCatalogServer {
  return new MCPCatalogServer(config);
}

export type { MCPServerConfig, CatalogDataProvider, CheckoutProvider };
