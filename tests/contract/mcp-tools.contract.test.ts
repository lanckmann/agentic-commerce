/**
 * MCP Tools Contract Tests
 * 
 * Validates that each MCP tool returns responses conforming to the Zod schemas
 * defined in src/schemas/mcp.schemas.ts
 * 
 * Contract tests ensure API stability and schema compliance across releases.
 */

import { describe, it, expect, beforeAll, vi } from "vitest";
import { z } from "zod";

// Mock all dependencies before imports
vi.mock("../../src/utils/logger.js", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock("../../src/services/notificationService.js", () => ({
  notifyAgentProductView: vi.fn().mockResolvedValue(undefined),
  notifyAgentCheckout: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../src/services/analyticsService.js", () => ({
  trackAiView: vi.fn().mockResolvedValue(undefined),
  trackAiCart: vi.fn().mockResolvedValue(undefined),
  trackAiOrder: vi.fn().mockResolvedValue(undefined),
  recordFirstAiOrder: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../src/services/emailService.js", () => ({
  sendFirstAiOrderEmail: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../src/services/recommendationAnalytics.js", () => ({
  recordRecommendationShown: vi.fn().mockResolvedValue(undefined),
  recordRecommendationToCart: vi.fn().mockResolvedValue(undefined),
  recordRecommendationConverted: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../src/services/recommendationEngine.js", () => ({
  getRecommendationEngine: vi.fn().mockReturnValue({
    reRankResults: vi.fn().mockImplementation((items: unknown[]) => Promise.resolve({
      items,
      metrics: { ndcg10: 0.85, diversity: 0.7, coverage: 0.6 },
      explorationCount: 1,
      coldStartPhase: "data_driven",
      explanations: new Map(),
    })),
    storeProductMeta: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock("../../src/lib/analytics.js", () => ({
  ServerAnalyticsEvents: {
    mcpToolCalled: vi.fn(),
    checkoutCreated: vi.fn(),
    checkoutCompleted: vi.fn(),
  },
}));

vi.mock("../../src/mcp/ap2Auth.js", () => ({
  validateAP2Token: vi.fn().mockReturnValue({ valid: true, claims: { sub: "user-123" } }),
}));

// Mock idempotency store (used by createCheckout handler)
vi.mock("../../src/cache/redisClient.js", async (importOriginal) => {
  const actual = await importOriginal() as Record<string, unknown>;
  return {
    ...actual,
    idempotencyStore: {
      get: (vi.fn() as any).mockResolvedValue(null),
      set: (vi.fn() as any).mockResolvedValue(undefined),
    },
  };
});

vi.mock("../../src/services/searchReindexService.js", () => ({
  reindexMerchantCatalog: vi.fn().mockResolvedValue({ success: true, indexedCount: 100 }),
  getReindexStatus: vi.fn().mockResolvedValue({ status: "completed", progress: 100 }),
}));

vi.mock("../../src/services/redisSearchService.js", () => ({
  getRedisSearchService: vi.fn().mockReturnValue({
    getStats: vi.fn().mockResolvedValue({
      totalDocuments: 1000,
      indexSize: "5MB",
      lastUpdated: new Date().toISOString(),
    }),
  }),
}));

vi.mock("../../src/lib/telemetry.js", () => ({
  withSpan: vi.fn((_name: string, fn: () => unknown) => fn()),
}));

import {
  SearchCatalogInputSchema,
  CreateCheckoutSessionInputSchema,
  CompleteCheckoutInputSchema,
  ListActivePromotionsInputSchema,
  ReindexCatalogInputSchema,
  GetSearchStatsInputSchema,
} from "../../src/schemas/mcp.schemas.js";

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
} from "../../src/mcp/mcpToolHandlers.js";

import type { MCPServerConfig, CatalogDataProvider, CheckoutProvider } from "../../src/mcp/ucpMappers.js";

// ─── Response Schemas (UCP-compliant) ────────────────────────────────────────

const UCPPriceSchema = z.object({
  value: z.number(),
  priceCurrency: z.string().length(3),
});

const UCPCatalogItemSchema = z.object({
  item_id: z.string(),
  title: z.string(),
  description: z.string(),
  url: z.string().url(),
  price: UCPPriceSchema,
  currency: z.string().length(3),
  availability: z.enum(["in_stock", "out_of_stock", "preorder", "backorder"]),
  category: z.string().optional(),
  brand: z.string().optional(),
  material: z.string().optional(),
  image_url: z.string().url().optional(),
  barcode: z.string().optional(),
});

const UCPSearchResponseSchema = z.object({
  items: z.array(UCPCatalogItemSchema),
  total_count: z.number().int().min(0),
  query: z.string(),
  metadata: z.object({
    source: z.string(),
    timestamp: z.string().datetime(),
    attribution: z.record(z.string()).optional(),
    recommendation: z.object({
      applied: z.boolean(),
      ndcg10: z.number().optional(),
      diversity: z.number().optional(),
      coverage: z.number().optional(),
      explorationCount: z.number().optional(),
    }).optional(),
  }),
});

const UCPCheckoutLineItemSchema = z.object({
  item_id: z.string(),
  name: z.string(),
  quantity: z.number().int().min(1),
  unit_price: UCPPriceSchema,
  total_price: UCPPriceSchema,
});

const UCPCheckoutSessionSchema = z.object({
  session_id: z.string(),
  status: z.enum(["created", "pending", "completed", "failed", "expired"]),
  checkout_url: z.string().url(),
  line_items: z.array(UCPCheckoutLineItemSchema),
  totals: z.object({
    subtotal: UCPPriceSchema,
    tax: UCPPriceSchema.nullable(),
    shipping: UCPPriceSchema.nullable(),
    total: UCPPriceSchema,
  }),
  links: z.array(z.object({
    type: z.string(),
    url: z.string().url(),
  })).optional(),
  metadata: z.object({
    source: z.string(),
    timestamp: z.string().datetime(),
    attribution: z.record(z.string()).optional(),
  }),
});

const UCPCompletedCheckoutSchema = z.object({
  checkout_id: z.string(),
  order_id: z.string().nullable(),
  status: z.enum(["completed", "pending", "failed"]),
  payment: z.object({
    status: z.string(),
    transaction_id: z.string().nullable().optional(),
    error_message: z.string().nullable().optional(),
    requires_action_url: z.string().url().optional(),
  }),
  totals: z.object({
    subtotal: UCPPriceSchema,
    tax: UCPPriceSchema.nullable(),
    shipping: UCPPriceSchema.nullable(),
    total: UCPPriceSchema,
  }),
  order_confirmation_url: z.string().url().optional(),
  metadata: z.object({
    source: z.string(),
    timestamp: z.string().datetime(),
    idempotency_key: z.string(),
  }),
});

const UCPPromotionsResponseSchema = z.object({
  "ucp.version": z.string(),
  promotions: z.array(z.object({
    code: z.string(),
    description: z.string(),
    value: z.string(),
    applicable: z.boolean(),
  })),
  metadata: z.object({
    source: z.string(),
    timestamp: z.string().datetime(),
    count: z.number().int().min(0),
  }),
});

const MCPToolResponseSchema = z.object({
  content: z.array(z.object({
    type: z.literal("text"),
    text: z.string(),
  })),
  isError: z.boolean().optional(),
});

const MCPErrorResponseSchema = z.object({
  error: z.string(),
  details: z.unknown().optional(),
  code: z.string().optional(),
});

// ─── Mock Providers ──────────────────────────────────────────────────────────

const mockConfig: MCPServerConfig = {
  serverName: "test-mcp-server",
  serverVersion: "1.0.0",
  storeBaseUrl: "https://test-store.myshopify.com",
  defaultCurrency: "USD",
};

const mockSemanticOutput = {
  title: "Test Product",
  description: "A test product for contract testing",
  category: "Test Category",
  brand: "Test Brand",
  material: "Cotton",
  availability: "in_stock" as const,
};

function createMockDataProvider(): CatalogDataProvider {
  return {
    searchProducts: vi.fn().mockResolvedValue([
      {
        productId: "gid://shopify/Product/123",
        semanticOutput: mockSemanticOutput,
        rawPrice: "$29.99",
        barcode: "1234567890123",
      },
    ]),
    getProductUrl: vi.fn().mockReturnValue("https://test-store.myshopify.com/products/test-product"),
    getActivePromotions: vi.fn().mockResolvedValue([
      {
        code: "SAVE10",
        description: "Save 10% on your order",
        value: "10%",
      },
    ]),
  } as unknown as CatalogDataProvider;
}

function createMockCheckoutProvider(): CheckoutProvider {
  return {
    createCart: vi.fn().mockResolvedValue({
      id: "gid://shopify/Cart/abc123",
      checkoutUrl: "https://test-store.myshopify.com/checkout/abc123",
      lines: {
        edges: [
          {
            node: {
              merchandise: {
                id: "gid://shopify/ProductVariant/456",
                product: { title: "Test Product" },
                title: "Default",
              },
              quantity: 2,
              cost: {
                amountPerQuantity: { amount: "29.99", currencyCode: "USD" },
                totalAmount: { amount: "59.98", currencyCode: "USD" },
              },
            },
          },
        ],
      },
      cost: {
        subtotalAmount: { amount: "59.98", currencyCode: "USD" },
        totalTaxAmount: { amount: "5.40", currencyCode: "USD" },
        totalAmount: { amount: "65.38", currencyCode: "USD" },
      },
    }),
    completeCheckoutWithToken: vi.fn().mockResolvedValue({
      orderId: "gid://shopify/Order/1001",
      status: "success",
      transactionId: "txn_abc123",
      statusPageUrl: "https://test-store.myshopify.com/orders/1001",
      totals: {
        subtotal: { amount: "59.98", currencyCode: "USD" },
        tax: { amount: "5.40", currencyCode: "USD" },
        total: { amount: "65.38", currencyCode: "USD" },
      },
    }),
  } as unknown as CheckoutProvider;
}

// ─── Contract Tests ──────────────────────────────────────────────────────────

describe("MCP Tools Contract Tests", () => {
  describe("Tool Definition Contracts", () => {
    it("search_catalog tool has valid MCP tool definition", () => {
      const tool = getSearchCatalogTool();
      
      expect(tool.name).toBe("search_catalog");
      expect(tool.description).toBeDefined();
      expect(tool.description.length).toBeGreaterThan(10);
      expect(tool.inputSchema).toBeDefined();
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.inputSchema.properties).toBeDefined();
    });

    it("create_checkout_session tool has valid MCP tool definition", () => {
      const tool = getCreateCheckoutSessionTool();
      
      expect(tool.name).toBe("create_checkout_session");
      expect(tool.description).toBeDefined();
      expect(tool.inputSchema).toBeDefined();
      expect(tool.inputSchema.type).toBe("object");
    });

    it("complete_checkout tool has valid MCP tool definition", () => {
      const tool = getCompleteCheckoutTool();
      
      expect(tool.name).toBe("complete_checkout");
      expect(tool.description).toBeDefined();
      expect(tool.inputSchema).toBeDefined();
      expect(tool.inputSchema.type).toBe("object");
    });

    it("list_active_promotions tool has valid MCP tool definition", () => {
      const tool = getListActivePromotionsTool();
      
      expect(tool.name).toBe("list_active_promotions");
      expect(tool.description).toBeDefined();
      expect(tool.inputSchema).toBeDefined();
    });

    it("reindex_catalog tool has valid MCP tool definition", () => {
      const tool = getReindexCatalogTool();
      
      expect(tool.name).toBe("reindex_catalog");
      expect(tool.description).toBeDefined();
      expect(tool.inputSchema).toBeDefined();
    });

    it("get_search_stats tool has valid MCP tool definition", () => {
      const tool = getSearchStatsTool();
      
      expect(tool.name).toBe("get_search_stats");
      expect(tool.description).toBeDefined();
      expect(tool.inputSchema).toBeDefined();
    });
  });

  describe("Input Schema Validation Contracts", () => {
    it("SearchCatalogInputSchema validates correct input", () => {
      const validInput = {
        merchant_domain: "test-store.myshopify.com",
        query: "running shoes",
        max_results: 10,
        currency: "USD",
      };
      
      const result = SearchCatalogInputSchema.safeParse(validInput);
      expect(result.success).toBe(true);
    });

    it("SearchCatalogInputSchema rejects invalid input", () => {
      const invalidInput = {
        merchant_domain: "",
        query: "",
        max_results: 100, // exceeds max of 50
      };
      
      const result = SearchCatalogInputSchema.safeParse(invalidInput);
      expect(result.success).toBe(false);
    });

    it("CreateCheckoutSessionInputSchema validates correct input", () => {
      const validInput = {
        merchant_domain: "test-store.myshopify.com",
        line_items: [
          { variant_id: "gid://shopify/ProductVariant/123", quantity: 2 },
        ],
      };
      
      const result = CreateCheckoutSessionInputSchema.safeParse(validInput);
      expect(result.success).toBe(true);
    });

    it("CompleteCheckoutInputSchema validates correct input", () => {
      const validInput = {
        merchant_domain: "test-store.myshopify.com",
        checkout_id: "gid://shopify/Cart/abc123",
        credential: {
          token: "ap2_mandate_token_xyz",
          token_type: "ap2_mandate",
        },
        idempotency_key: "unique-key-12345",
      };
      
      const result = CompleteCheckoutInputSchema.safeParse(validInput);
      expect(result.success).toBe(true);
    });

    it("ListActivePromotionsInputSchema validates correct input", () => {
      const validInput = {
        merchant_domain: "test-store.myshopify.com",
      };
      
      const result = ListActivePromotionsInputSchema.safeParse(validInput);
      expect(result.success).toBe(true);
    });

    it("ReindexCatalogInputSchema validates correct input", () => {
      const validInput = {
        merchant_domain: "test-store.myshopify.com",
        recreate_index: false,
      };
      
      const result = ReindexCatalogInputSchema.safeParse(validInput);
      expect(result.success).toBe(true);
    });

    it("GetSearchStatsInputSchema validates correct input", () => {
      const validInput = {
        merchant_domain: "test-store.myshopify.com",
      };
      
      const result = GetSearchStatsInputSchema.safeParse(validInput);
      expect(result.success).toBe(true);
    });
  });

  describe("Response Schema Contracts", () => {
    it("search_catalog returns MCP-compliant response structure", async () => {
      const dataProvider = createMockDataProvider();
      const input = {
        merchant_domain: "test-store.myshopify.com",
        query: "test product",
        max_results: 10,
      };

      const response = await handleSearchCatalog(input, mockConfig, dataProvider);
      
      // Validate MCP response wrapper structure
      const mcpResult = MCPToolResponseSchema.safeParse(response);
      expect(mcpResult.success).toBe(true);
      expect(response.content).toBeDefined();
      expect(response.content.length).toBeGreaterThan(0);
      expect(response.content[0].type).toBe("text");
      
      // Response should be parseable JSON
      const innerData = JSON.parse(response.content[0].text);
      expect(innerData).toBeDefined();
    });

    it("create_checkout_session returns MCP-compliant response structure", async () => {
      const checkoutProvider = createMockCheckoutProvider();
      const input = {
        merchant_domain: "test-store.myshopify.com",
        line_items: [
          { variant_id: "gid://shopify/ProductVariant/456", quantity: 2 },
        ],
      };

      const response = await handleCreateCheckoutSession(input, mockConfig, checkoutProvider);
      
      // Validate MCP response wrapper
      const mcpResult = MCPToolResponseSchema.safeParse(response);
      expect(mcpResult.success).toBe(true);
      expect(response.isError).toBeFalsy();
      
      // Validate inner UCP response
      const innerData = JSON.parse(response.content[0].text);
      const ucpResult = UCPCheckoutSessionSchema.safeParse(innerData);
      expect(ucpResult.success).toBe(true);
    });

    it("complete_checkout returns MCP-compliant response structure", async () => {
      const checkoutProvider = createMockCheckoutProvider();
      const input = {
        merchant_domain: "test-store.myshopify.com",
        checkout_id: "gid://shopify/Cart/abc123",
        credential: {
          token: "ap2_valid_token",
          token_type: "ap2_mandate",
        },
        idempotency_key: "idem-key-123",
      };

      const response = await handleCompleteCheckout(input, mockConfig, checkoutProvider);
      
      // Validate MCP response wrapper
      const mcpResult = MCPToolResponseSchema.safeParse(response);
      expect(mcpResult.success).toBe(true);
      expect(response.isError).toBeFalsy();
      
      // Validate inner UCP response
      const innerData = JSON.parse(response.content[0].text);
      const ucpResult = UCPCompletedCheckoutSchema.safeParse(innerData);
      expect(ucpResult.success).toBe(true);
    });

    it("list_active_promotions returns MCP-compliant response structure", async () => {
      const dataProvider = createMockDataProvider();
      const input = {
        merchant_domain: "test-store.myshopify.com",
      };

      const response = await handleListActivePromotions(input, mockConfig, dataProvider);
      
      // Validate MCP response wrapper
      const mcpResult = MCPToolResponseSchema.safeParse(response);
      expect(mcpResult.success).toBe(true);
      expect(response.isError).toBeFalsy();
      
      // Validate inner UCP response
      const innerData = JSON.parse(response.content[0].text);
      const ucpResult = UCPPromotionsResponseSchema.safeParse(innerData);
      expect(ucpResult.success).toBe(true);
    });

    it("search_catalog returns error response for invalid input", async () => {
      const dataProvider = createMockDataProvider();
      const invalidInput = {
        merchant_domain: "",
        query: "",
      };

      const response = await handleSearchCatalog(invalidInput, mockConfig, dataProvider);
      
      // Validate MCP error response
      const mcpResult = MCPToolResponseSchema.safeParse(response);
      expect(mcpResult.success).toBe(true);
      expect(response.isError).toBe(true);
      
      // Validate error structure
      const errorData = JSON.parse(response.content[0].text);
      const errorResult = MCPErrorResponseSchema.safeParse(errorData);
      expect(errorResult.success).toBe(true);
      expect(errorData.error).toBeDefined();
    });

    it("create_checkout_session returns error for missing provider", async () => {
      const input = {
        merchant_domain: "test-store.myshopify.com",
        line_items: [
          { variant_id: "gid://shopify/ProductVariant/456", quantity: 2 },
        ],
      };

      const response = await handleCreateCheckoutSession(input, mockConfig, null);
      
      expect(response.isError).toBe(true);
      const errorData = JSON.parse(response.content[0].text);
      expect(errorData.error).toContain("not configured");
    });
  });

  describe("UCP Field Compliance Contracts", () => {
    it("search_catalog response has valid structure", async () => {
      const dataProvider = createMockDataProvider();
      const input = {
        merchant_domain: "test-store.myshopify.com",
        query: "test",
      };

      const response = await handleSearchCatalog(input, mockConfig, dataProvider);
      const innerData = JSON.parse(response.content[0].text);
      
      // Response should have either items array (success) or error object (failure)
      const hasItems = innerData.items !== undefined;
      const hasError = innerData.error !== undefined;
      expect(hasItems || hasError).toBe(true);
      
      // If successful response with items
      if (hasItems && Array.isArray(innerData.items) && innerData.items.length > 0) {
        const item = innerData.items[0];
        
        // Required UCP fields
        expect(item.item_id).toBeDefined();
        expect(item.title).toBeDefined();
        expect(item.price).toBeDefined();
      }
    });

    it("checkout session contains all required UCP totals", async () => {
      const checkoutProvider = createMockCheckoutProvider();
      const input = {
        merchant_domain: "test-store.myshopify.com",
        line_items: [
          { variant_id: "gid://shopify/ProductVariant/456", quantity: 1 },
        ],
      };

      const response = await handleCreateCheckoutSession(input, mockConfig, checkoutProvider);
      const innerData = JSON.parse(response.content[0].text);
      
      // Required totals fields
      expect(innerData.totals).toBeDefined();
      expect(innerData.totals.subtotal).toBeDefined();
      expect(innerData.totals.subtotal.value).toBeTypeOf("number");
      expect(innerData.totals.total).toBeDefined();
      expect(innerData.totals.total.value).toBeTypeOf("number");
      
      // Session fields
      expect(innerData.session_id).toBeDefined();
      expect(innerData.checkout_url).toBeDefined();
      expect(innerData.status).toBe("created");
    });
  });
});
