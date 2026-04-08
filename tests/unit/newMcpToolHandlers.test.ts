/**
 * Comprehensive Unit Tests for All 10 MCP Tool Handlers
 * 
 * Test Coverage:
 * - search_catalog: catalog search with price filtering, UCP mapping
 * - create_checkout_session: cart creation, line items, discount codes
 * - complete_checkout: AP2 token validation, order completion
 * - list_active_promotions: discount code discovery
 * - search_by_intent: semantic/intent-based search
 * - get_product_facts: product enrichment data retrieval
 * - get_order_status: order tracking and status
 * - write_metafields: metafield writing with namespace validation
 * - get_shipping_policy: shipping policy retrieval
 * - get_return_policy: return policy UCP mapping
 * 
 * @vitest-environment node
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

// Mock logger before imports
vi.mock("../../src/utils/logger.js", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock notification/analytics services
vi.mock("../../src/services/notificationService.js", () => ({
  notifyAgentProductView: (vi.fn() as any).mockResolvedValue(undefined),
  notifyAgentCheckout: (vi.fn() as any).mockResolvedValue(undefined),
}));

vi.mock("../../src/services/analyticsService.js", () => ({
  trackAiView: (vi.fn() as any).mockResolvedValue(undefined),
  trackAiCart: (vi.fn() as any).mockResolvedValue(undefined),
  trackAiOrder: (vi.fn() as any).mockResolvedValue(undefined),
  recordFirstAiOrder: (vi.fn() as any).mockResolvedValue(undefined),
}));

vi.mock("../../src/services/emailService.js", () => ({
  sendFirstAiOrderEmail: (vi.fn() as any).mockResolvedValue(undefined),
}));

vi.mock("../../src/services/recommendationAnalytics.js", () => ({
  recordRecommendationShown: (vi.fn() as any).mockResolvedValue(undefined),
  recordRecommendationToCart: (vi.fn() as any).mockResolvedValue(undefined),
  recordRecommendationConverted: (vi.fn() as any).mockResolvedValue(undefined),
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
  validateAP2Token: vi.fn().mockReturnValue({ valid: true, claims: { sub: 'user-123' } }),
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

const {
  // Original 4 tools
  handleSearchCatalog,
  handleCreateCheckoutSession,
  handleCompleteCheckout,
  handleListActivePromotions,
  getSearchCatalogTool,
  getCreateCheckoutSessionTool,
  getCompleteCheckoutTool,
  getListActivePromotionsTool,
  // New 6 tools
  handleSearchByIntent,
  handleGetProductFacts,
  handleGetOrderStatus,
  handleWriteMetafields,
  handleGetShippingPolicy,
  handleGetReturnPolicy,
  getSearchByIntentTool,
  getGetProductFactsTool,
  getGetOrderStatusTool,
  getWriteMetafieldsTool,
  getGetShippingPolicyTool,
  getGetReturnPolicyTool,
} = await import("../../src/mcp/mcpToolHandlers.js");

// Import AP2 mock for manipulation in tests
const mockAP2Auth = await import("../../src/mcp/ap2Auth.js");

import type { MCPServerConfig, CatalogDataProvider, CheckoutProvider } from "../../src/mcp/ucpMappers.js";

// ─── Test Fixtures ─────────────────────────────────────────────────────

const mockConfig: MCPServerConfig = {
  serverName: "test-server",
  serverVersion: "1.0.0",
  storeBaseUrl: "https://test-store.myshopify.com",
  defaultCurrency: "USD",
};

function createMockDataProvider(overrides: Record<string, unknown> = {}): CatalogDataProvider {
  return {
    searchProducts: vi.fn<CatalogDataProvider["searchProducts"]>().mockResolvedValue([]),
    getProductUrl: vi.fn<CatalogDataProvider["getProductUrl"]>().mockReturnValue("https://test-store.myshopify.com/products/test"),
    ...overrides,
  } as CatalogDataProvider;
}

const mockSemanticOutput = {
  originalDescription: "Test product description",
  agenticDescription: {
    facts: "A sturdy hiking backpack. 40L capacity with waterproof coating.",
    feel: "Perfect for weekend adventures.",
    proof: "4.8/5 rating from 200+ reviews.",
    fullDescription: "A sturdy hiking backpack. 40L capacity with waterproof coating. Perfect for weekend adventures. 4.8/5 rating from 200+ reviews.",
  },
  productFacts: {
    productType: "Backpack",
    dimensions: { length: "60cm", width: "35cm", height: "25cm", unit: "cm" },
    weight: { value: 1.2, unit: "kg" },
    materials: ["nylon", "polyester"],
    quantitativeSpecs: { capacity: "40L" },
  },
  shippingPolicy: {
    freeShippingThreshold: 50,
    estimatedDeliveryDays: { min: 3, max: 7 },
    shippingCost: 5.99,
    internationalAvailable: true,
    carriers: ["USPS", "FedEx"],
    restrictions: [] as string[],
  },
  returnPolicy: {
    returnWindowDays: 30,
    refundType: "full" as const,
    conditionsRequired: ["unused", "original packaging"],
    returnShippingPaidBy: "customer" as const,
    restockingFeePercent: 0,
    nonReturnableItems: ["sale items"],
    applicableCountryIso: "US",
  },
  warnings: [],
  processingMetadata: {
    model: "claude-sonnet-4-20250514",
    inputTokens: 100,
    outputTokens: 200,
    processingTimeMs: 500,
  },
};

const mockProduct = {
  id: "gid://shopify/Product/12345",
  title: "Hiking Backpack Pro",
  descriptionHtml: "<p>Great backpack</p>",
  description: "Great backpack",
  handle: "hiking-backpack-pro",
  productType: "Backpack",
  vendor: "OutdoorGear",
  tags: ["hiking", "outdoor"],
  variants: [
    {
      id: "gid://shopify/ProductVariant/111",
      title: "Default",
      price: "79.99",
      sku: "HBP-001",
      barcode: "1234567890",
      inventoryQuantity: 50,
      metafields: [],
    },
  ],
  metafields: [
    { id: "gid://shopify/Metafield/1", namespace: "agentic_commerce", key: "facts", value: "Sturdy and waterproof", type: "single_line_text_field" },
    { id: "gid://shopify/Metafield/2", namespace: "ai_enrichment", key: "sentiment", value: "positive", type: "single_line_text_field" },
    { id: "gid://shopify/Metafield/3", namespace: "global", key: "title_tag", value: "SEO title", type: "single_line_text_field" },
  ],
};

// ─── Tool Definition Tests ─────────────────────────────────────────────

// ─── Checkout Provider Mock ────────────────────────────────────────────

function createMockCheckoutProvider(overrides: Record<string, unknown> = {}): CheckoutProvider {
  return {
    createCart: (vi.fn() as any).mockResolvedValue({
      id: "gid://shopify/Cart/abc123",
      checkoutUrl: "https://test-store.myshopify.com/checkout/abc123",
      lines: {
        edges: [
          {
            node: {
              id: "line_1",
              quantity: 2,
              merchandise: {
                id: "gid://shopify/ProductVariant/111",
                title: "Default",
                product: { title: "Hiking Backpack Pro" },
              },
              cost: {
                amountPerQuantity: { amount: "79.99", currencyCode: "USD" },
                totalAmount: { amount: "159.98", currencyCode: "USD" },
              },
            },
          },
        ],
      },
      cost: {
        subtotalAmount: { amount: "159.98", currencyCode: "USD" },
        totalTaxAmount: { amount: "12.80", currencyCode: "USD" },
        totalAmount: { amount: "172.78", currencyCode: "USD" },
      },
    }),
    completeCheckoutWithToken: (vi.fn() as any).mockResolvedValue({
      orderId: "gid://shopify/Order/1001",
      status: "success",
      transactionId: "txn_abc123",
      statusPageUrl: "https://test-store.myshopify.com/orders/1001",
      totals: {
        subtotal: { amount: "159.98", currencyCode: "USD" },
        tax: { amount: "12.80", currencyCode: "USD" },
        total: { amount: "172.78", currencyCode: "USD" },
      },
    }),
    ...overrides,
  } as CheckoutProvider;
}

// ════════════════════════════════════════════════════════════════════════════
// ORIGINAL 4 TOOLS: search_catalog, create_checkout_session, complete_checkout, list_active_promotions
// ════════════════════════════════════════════════════════════════════════════

describe("Original MCP Tool Definitions", () => {
  test("getSearchCatalogTool returns correct structure", () => {
    const tool = getSearchCatalogTool();
    expect(tool.name).toBe("search_catalog");
    expect(tool.description).toBeTruthy();
    expect(tool.inputSchema.type).toBe("object");
  });

  test("getCreateCheckoutSessionTool returns correct structure", () => {
    const tool = getCreateCheckoutSessionTool();
    expect(tool.name).toBe("create_checkout_session");
    expect(tool.inputSchema.type).toBe("object");
  });

  test("getCompleteCheckoutTool returns correct structure", () => {
    const tool = getCompleteCheckoutTool();
    expect(tool.name).toBe("complete_checkout");
    expect(tool.inputSchema.type).toBe("object");
  });

  test("getListActivePromotionsTool returns correct structure", () => {
    const tool = getListActivePromotionsTool();
    expect(tool.name).toBe("list_active_promotions");
    expect(tool.inputSchema.type).toBe("object");
  });
});

// ─── search_catalog Handler Tests ──────────────────────────────────────

describe("handleSearchCatalog", () => {
  test("returns validation error on invalid input", async () => {
    const result = await handleSearchCatalog({}, mockConfig, null);
    expect(result.isError).toBe(true);
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.error).toBe("Invalid input parameters");
  });

  test("returns error when provider is null", async () => {
    const result = await handleSearchCatalog(
      { merchant_domain: "test.myshopify.com", query: "backpack" },
      mockConfig,
      null
    );
    expect(result.isError).toBe(true);
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.error).toBe("Catalog data provider not configured");
  });

  test("returns UCP-compliant search results", async () => {
    const provider = createMockDataProvider({
      searchProducts: (vi.fn() as any).mockResolvedValue([
        {
          semanticOutput: mockSemanticOutput,
          rawPrice: "$79.99",
          productId: "gid://shopify/Product/12345",
          barcode: "1234567890",
        },
      ]),
    });

    const result = await handleSearchCatalog(
      { merchant_domain: "test.myshopify.com", query: "hiking backpack", max_results: 10 },
      mockConfig,
      provider
    );

    expect(result.isError).toBeUndefined();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.items).toHaveLength(1);
    expect(parsed.query).toBe("hiking backpack");
    expect(parsed.metadata.source).toBe("test-server");
  });

  test("applies price_min filter", async () => {
    const provider = createMockDataProvider({
      searchProducts: (vi.fn() as any).mockResolvedValue([
        { semanticOutput: mockSemanticOutput, rawPrice: "$29.99", productId: "p1" },
        { semanticOutput: mockSemanticOutput, rawPrice: "$79.99", productId: "p2" },
      ]),
    });

    const result = await handleSearchCatalog(
      { merchant_domain: "test.myshopify.com", query: "backpack", price_min: 50 },
      mockConfig,
      provider
    );

    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.items.every((item: { price: { value: number } }) => item.price.value >= 50)).toBe(true);
  });

  test("handles search provider errors gracefully", async () => {
    const provider = createMockDataProvider({
      searchProducts: (vi.fn() as any).mockRejectedValue(new Error("Search service unavailable")),
    });

    const result = await handleSearchCatalog(
      { merchant_domain: "test.myshopify.com", query: "test" },
      mockConfig,
      provider
    );

    expect(result.isError).toBe(true);
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.error).toBe("Failed to search catalog");
  });
});

// ─── create_checkout_session Handler Tests ─────────────────────────────

describe("handleCreateCheckoutSession", () => {
  test("returns validation error on invalid input", async () => {
    const result = await handleCreateCheckoutSession({}, mockConfig, null);
    expect(result.isError).toBe(true);
  });

  test("returns error when checkout provider is null", async () => {
    const result = await handleCreateCheckoutSession(
      {
        merchant_domain: "test.myshopify.com",
        line_items: [{ variant_id: "gid://shopify/ProductVariant/111", quantity: 1 }],
      },
      mockConfig,
      null
    );
    expect(result.isError).toBe(true);
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.error).toBe("Checkout provider not configured");
  });

  test("creates checkout session with line items", async () => {
    const checkoutProvider = createMockCheckoutProvider();

    const result = await handleCreateCheckoutSession(
      {
        merchant_domain: "test.myshopify.com",
        line_items: [{ variant_id: "gid://shopify/ProductVariant/111", quantity: 2 }],
      },
      mockConfig,
      checkoutProvider
    );

    expect(result.isError).toBeUndefined();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.session_id).toBeDefined();
    expect(parsed.checkout_url).toContain("checkout");
    expect(parsed.line_items).toHaveLength(1);
    expect(parsed.totals.total.value).toBe(172.78);
  });

  test("handles cart creation errors", async () => {
    const checkoutProvider = createMockCheckoutProvider({
      createCart: (vi.fn() as any).mockRejectedValue(new Error("Cart limit exceeded")),
    });

    const result = await handleCreateCheckoutSession(
      {
        merchant_domain: "test.myshopify.com",
        line_items: [{ variant_id: "gid://shopify/ProductVariant/111", quantity: 1 }],
      },
      mockConfig,
      checkoutProvider
    );

    expect(result.isError).toBe(true);
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.error).toBe("Failed to create checkout session");
  });
});

// ─── complete_checkout Handler Tests ───────────────────────────────────

describe("handleCompleteCheckout", () => {
  test("returns validation error on invalid input", async () => {
    const result = await handleCompleteCheckout({}, mockConfig, null);
    expect(result.isError).toBe(true);
  });

  test("returns error when AP2 token is invalid", async () => {
    (mockAP2Auth.validateAP2Token as any).mockReturnValueOnce({ valid: false, error: "Token expired" });

    const result = await handleCompleteCheckout(
      {
        merchant_domain: "test.myshopify.com",
        checkout_id: "gid://shopify/Cart/abc123",
        credential: { token: "invalid-token" },
        idempotency_key: "idem-123",
      },
      mockConfig,
      createMockCheckoutProvider()
    );

    expect(result.isError).toBe(true);
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.error).toBe("AP2 token verification failed");
    expect(parsed.code).toBe("UNAUTHORIZED");
  });

  test("returns error when checkout provider is null", async () => {
    (mockAP2Auth.validateAP2Token as any).mockReturnValue({ valid: true });

    const result = await handleCompleteCheckout(
      {
        merchant_domain: "test.myshopify.com",
        checkout_id: "gid://shopify/Cart/abc123",
        credential: { token: "valid-token" },
        idempotency_key: "idem-123",
      },
      mockConfig,
      null
    );

    expect(result.isError).toBe(true);
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.error).toBe("Checkout provider not configured");
  });

  test("completes checkout successfully", async () => {
    (mockAP2Auth.validateAP2Token as any).mockReturnValue({ valid: true });
    const checkoutProvider = createMockCheckoutProvider();

    const result = await handleCompleteCheckout(
      {
        merchant_domain: "test.myshopify.com",
        checkout_id: "gid://shopify/Cart/abc123",
        credential: { token: "valid-ap2-token" },
        idempotency_key: "idem-123",
      },
      mockConfig,
      checkoutProvider
    );

    expect(result.isError).toBeUndefined();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.checkout_id).toBe("gid://shopify/Cart/abc123");
    expect(parsed.order_id).toBe("gid://shopify/Order/1001");
    expect(parsed.status).toBe("completed");
    expect(parsed.payment.status).toBe("success");
  });

  test("handles checkout completion errors", async () => {
    (mockAP2Auth.validateAP2Token as any).mockReturnValue({ valid: true });
    const checkoutProvider = createMockCheckoutProvider({
      completeCheckoutWithToken: (vi.fn() as any).mockRejectedValue(new Error("Payment declined")),
    });

    const result = await handleCompleteCheckout(
      {
        merchant_domain: "test.myshopify.com",
        checkout_id: "gid://shopify/Cart/abc123",
        credential: { token: "valid-ap2-token" },
        idempotency_key: "idem-123",
      },
      mockConfig,
      checkoutProvider
    );

    expect(result.isError).toBe(true);
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.error).toBe("Failed to complete checkout");
  });
});

// ─── list_active_promotions Handler Tests ──────────────────────────────

describe("handleListActivePromotions", () => {
  test("returns validation error on invalid input", async () => {
    const result = await handleListActivePromotions({}, mockConfig, null);
    expect(result.isError).toBe(true);
  });

  test("returns empty promotions when provider has no getActivePromotions", async () => {
    const provider = createMockDataProvider();

    const result = await handleListActivePromotions(
      { merchant_domain: "test.myshopify.com" },
      mockConfig,
      provider
    );

    expect(result.isError).toBeUndefined();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.promotions).toEqual([]);
  });

  test("returns active promotions", async () => {
    const provider = createMockDataProvider({
      getActivePromotions: (vi.fn() as any).mockResolvedValue([
        { code: "SAVE10", description: "10% off everything", value: "10%" },
        { code: "FREESHIP", description: "Free shipping", value: "Free shipping" },
      ]),
    });

    const result = await handleListActivePromotions(
      { merchant_domain: "test.myshopify.com" },
      mockConfig,
      provider
    );

    expect(result.isError).toBeUndefined();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.promotions).toHaveLength(2);
    expect(parsed.promotions[0].code).toBe("SAVE10");
    expect(parsed.metadata.count).toBe(2);
  });

  test("handles promotions retrieval errors", async () => {
    const provider = createMockDataProvider({
      getActivePromotions: (vi.fn() as any).mockRejectedValue(new Error("API error")),
    });

    const result = await handleListActivePromotions(
      { merchant_domain: "test.myshopify.com" },
      mockConfig,
      provider
    );

    expect(result.isError).toBe(true);
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.error).toBe("Failed to retrieve promotions");
  });
});

// ════════════════════════════════════════════════════════════════════════════
// NEW 6 TOOLS
// ════════════════════════════════════════════════════════════════════════════

describe("New MCP Tool Definitions", () => {
  test("getSearchByIntentTool returns correct structure", () => {
    const tool = getSearchByIntentTool();
    expect(tool.name).toBe("search_by_intent");
    expect(tool.description).toBeTruthy();
    expect(tool.inputSchema).toBeDefined();
    expect(tool.inputSchema.type).toBe("object");
  });

  test("getGetProductFactsTool returns correct structure", () => {
    const tool = getGetProductFactsTool();
    expect(tool.name).toBe("get_product_facts");
    expect(tool.inputSchema.type).toBe("object");
  });

  test("getGetOrderStatusTool returns correct structure", () => {
    const tool = getGetOrderStatusTool();
    expect(tool.name).toBe("get_order_status");
    expect(tool.inputSchema.type).toBe("object");
  });

  test("getWriteMetafieldsTool returns correct structure", () => {
    const tool = getWriteMetafieldsTool();
    expect(tool.name).toBe("write_metafields");
    expect(tool.inputSchema.type).toBe("object");
  });

  test("getGetShippingPolicyTool returns correct structure", () => {
    const tool = getGetShippingPolicyTool();
    expect(tool.name).toBe("get_shipping_policy");
    expect(tool.inputSchema.type).toBe("object");
  });

  test("getGetReturnPolicyTool returns correct structure", () => {
    const tool = getGetReturnPolicyTool();
    expect(tool.name).toBe("get_return_policy");
    expect(tool.inputSchema.type).toBe("object");
  });
});

// ─── search_by_intent Handler Tests ────────────────────────────────────

describe("handleSearchByIntent", () => {
  test("returns validation error on invalid input", async () => {
    const result = await handleSearchByIntent({}, mockConfig, null);
    expect(result.isError).toBe(true);
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.error).toBe("Invalid input parameters");
  });

  test("returns error when provider is null", async () => {
    const result = await handleSearchByIntent(
      { merchant_domain: "test.myshopify.com", intent: "gift for dad" },
      mockConfig,
      null
    );
    expect(result.isError).toBe(true);
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.error).toBe("Catalog data provider not configured");
  });

  test("falls back to keyword search when searchByIntent not available", async () => {
    const provider = createMockDataProvider({
      searchProducts: vi.fn<CatalogDataProvider["searchProducts"]>().mockResolvedValue([]),
    });

    const result = await handleSearchByIntent(
      { merchant_domain: "test.myshopify.com", intent: "gift for dad" },
      mockConfig,
      provider
    );

    expect(result.isError).toBeUndefined();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.items).toBeDefined();
    expect(parsed.query).toBe("gift for dad");
  });

  test("returns UCP results from semantic search", async () => {
    const provider = createMockDataProvider({
      searchByIntent: (vi.fn() as any).mockResolvedValue([
        {
          semanticOutput: mockSemanticOutput,
          rawPrice: "$79.99",
          productId: "gid://shopify/Product/12345",
          barcode: "1234567890",
        },
      ]),
    });

    const result = await handleSearchByIntent(
      { merchant_domain: "test.myshopify.com", intent: "hiking gear", max_results: 5 },
      mockConfig,
      provider
    );

    expect(result.isError).toBeUndefined();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0].price.value).toBe(79.99);
    expect(parsed.metadata.source).toBe("test-server");
  });

  test("handles provider errors gracefully", async () => {
    const provider = createMockDataProvider({
      searchByIntent: (vi.fn() as any).mockRejectedValue(new Error("API timeout")),
    });

    const result = await handleSearchByIntent(
      { merchant_domain: "test.myshopify.com", intent: "shoes" },
      mockConfig,
      provider
    );

    expect(result.isError).toBe(true);
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.error).toBe("Failed to search by intent");
  });
});

// ─── get_product_facts Handler Tests ───────────────────────────────────

describe("handleGetProductFacts", () => {
  test("returns validation error on invalid input", async () => {
    const result = await handleGetProductFacts({}, mockConfig, null);
    expect(result.isError).toBe(true);
  });

  test("returns error when fetchSingleProduct not available", async () => {
    const provider = createMockDataProvider();
    const result = await handleGetProductFacts(
      { merchant_domain: "test.myshopify.com", product_id: "gid://shopify/Product/12345" },
      mockConfig,
      provider
    );
    expect(result.isError).toBe(true);
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.error).toBe("Product fetch not available for this merchant");
  });

  test("returns error when product not found", async () => {
    const provider = createMockDataProvider({
      fetchSingleProduct: (vi.fn() as any).mockResolvedValue(null),
    });
    const result = await handleGetProductFacts(
      { merchant_domain: "test.myshopify.com", product_id: "gid://shopify/Product/99999" },
      mockConfig,
      provider
    );
    expect(result.isError).toBe(true);
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.error).toBe("Product not found");
  });

  test("returns enriched product facts with filtered metafields", async () => {
    const provider = createMockDataProvider({
      fetchSingleProduct: (vi.fn() as any).mockResolvedValue(mockProduct),
    });

    const result = await handleGetProductFacts(
      { merchant_domain: "test.myshopify.com", product_id: "gid://shopify/Product/12345" },
      mockConfig,
      provider
    );

    expect(result.isError).toBeUndefined();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.product_id).toBe("gid://shopify/Product/12345");
    expect(parsed.title).toBe("Hiking Backpack Pro");
    // Only agentic_commerce and ai_enrichment metafields included
    expect(parsed.enrichment["agentic_commerce.facts"]).toBe("Sturdy and waterproof");
    expect(parsed.enrichment["ai_enrichment.sentiment"]).toBe("positive");
    expect(parsed.enrichment["global.title_tag"]).toBeUndefined();
    expect(parsed.metadata.metafield_count).toBe(2);
    expect(parsed.variants).toHaveLength(1);
    expect(parsed.variants[0].available).toBe(true);
  });

  test("handles provider errors gracefully", async () => {
    const provider = createMockDataProvider({
      fetchSingleProduct: (vi.fn() as any).mockRejectedValue(new Error("GraphQL error")),
    });
    const result = await handleGetProductFacts(
      { merchant_domain: "test.myshopify.com", product_id: "gid://shopify/Product/12345" },
      mockConfig,
      provider
    );
    expect(result.isError).toBe(true);
  });
});

// ─── get_order_status Handler Tests ────────────────────────────────────

describe("handleGetOrderStatus", () => {
  test("returns validation error on invalid input", async () => {
    const result = await handleGetOrderStatus({}, mockConfig, null);
    expect(result.isError).toBe(true);
  });

  test("returns error when getOrderStatus not available", async () => {
    const provider = createMockDataProvider();
    const result = await handleGetOrderStatus(
      { merchant_domain: "test.myshopify.com", order_id: "#1001" },
      mockConfig,
      provider
    );
    expect(result.isError).toBe(true);
  });

  test("returns error when order not found", async () => {
    const provider = createMockDataProvider({
      getOrderStatus: (vi.fn() as any).mockResolvedValue(null),
    });
    const result = await handleGetOrderStatus(
      { merchant_domain: "test.myshopify.com", order_id: "#9999" },
      mockConfig,
      provider
    );
    expect(result.isError).toBe(true);
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.error).toBe("Order not found");
  });

  test("returns order status with tracking info", async () => {
    const mockOrder = {
      order_id: "gid://shopify/Order/1001",
      order_name: "#1001",
      status: "fulfilled",
      financial_status: "paid",
      fulfillment_status: "fulfilled",
      created_at: "2026-03-25T10:00:00Z",
      total: { amount: "159.98", currencyCode: "USD" },
      line_items: [{ title: "Hiking Backpack", quantity: 2, price: "79.99" }],
      tracking: { number: "1Z999AA10123456784", url: "https://track.ups.com/123", company: "UPS" },
      status_page_url: "https://test-store.myshopify.com/orders/1001",
    };

    const provider = createMockDataProvider({
      getOrderStatus: (vi.fn() as any).mockResolvedValue(mockOrder),
    });

    const result = await handleGetOrderStatus(
      { merchant_domain: "test.myshopify.com", order_id: "#1001" },
      mockConfig,
      provider
    );

    expect(result.isError).toBeUndefined();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.order_name).toBe("#1001");
    expect(parsed.financial_status).toBe("paid");
    expect(parsed.total.value).toBe(159.98);
    expect(parsed.tracking.company).toBe("UPS");
    expect(parsed.order_confirmation_url).toBeTruthy();
  });
});

// ─── write_metafields Handler Tests ────────────────────────────────────

describe("handleWriteMetafields", () => {
  test("returns validation error on invalid input", async () => {
    const result = await handleWriteMetafields({}, mockConfig, null);
    expect(result.isError).toBe(true);
  });

  test("rejects disallowed namespace", async () => {
    const result = await handleWriteMetafields(
      {
        merchant_domain: "test.myshopify.com",
        product_id: "gid://shopify/Product/12345",
        metafields: [{ namespace: "global", key: "hack", value: "evil", type: "single_line_text_field" }],
      },
      mockConfig,
      null
    );
    expect(result.isError).toBe(true);
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.error).toBe("Invalid input parameters");
  });

  test("rejects invalid key format", async () => {
    const result = await handleWriteMetafields(
      {
        merchant_domain: "test.myshopify.com",
        product_id: "gid://shopify/Product/12345",
        metafields: [{ namespace: "custom", key: "invalid-key!", value: "test", type: "single_line_text_field" }],
      },
      mockConfig,
      null
    );
    expect(result.isError).toBe(true);
  });

  test("returns error when writeProductMetafields not available", async () => {
    const provider = createMockDataProvider();
    const result = await handleWriteMetafields(
      {
        merchant_domain: "test.myshopify.com",
        product_id: "gid://shopify/Product/12345",
        metafields: [{ namespace: "custom", key: "note", value: "test" }],
      },
      mockConfig,
      provider
    );
    expect(result.isError).toBe(true);
  });

  test("writes metafields successfully", async () => {
    const provider = createMockDataProvider({
      writeProductMetafields: (vi.fn() as any).mockResolvedValue({
        success: true,
        setMetafields: [{ id: "gid://shopify/Metafield/100", namespace: "custom", key: "note" }],
        errors: [],
      }),
    });

    const result = await handleWriteMetafields(
      {
        merchant_domain: "test.myshopify.com",
        product_id: "gid://shopify/Product/12345",
        metafields: [{ namespace: "custom", key: "note", value: "AI enriched this product" }],
      },
      mockConfig,
      provider
    );

    expect(result.isError).toBeUndefined();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.success).toBe(true);
    expect(parsed.count).toBe(1);
    expect(parsed.written[0].namespace).toBe("custom");
  });

  test("reports write failures", async () => {
    const provider = createMockDataProvider({
      writeProductMetafields: (vi.fn() as any).mockResolvedValue({
        success: false,
        setMetafields: [],
        errors: ["Product not found"],
      }),
    });

    const result = await handleWriteMetafields(
      {
        merchant_domain: "test.myshopify.com",
        product_id: "gid://shopify/Product/99999",
        metafields: [{ namespace: "agentic_commerce", key: "facts", value: "test" }],
      },
      mockConfig,
      provider
    );

    expect(result.isError).toBe(true);
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.details.errors).toContain("Product not found");
  });
});

// ─── get_shipping_policy Handler Tests ─────────────────────────────────

describe("handleGetShippingPolicy", () => {
  test("returns validation error on invalid input", async () => {
    const result = await handleGetShippingPolicy({}, mockConfig, null);
    expect(result.isError).toBe(true);
  });

  test("returns error when getShippingPolicy not available", async () => {
    const provider = createMockDataProvider();
    const result = await handleGetShippingPolicy(
      { merchant_domain: "test.myshopify.com" },
      mockConfig,
      provider
    );
    expect(result.isError).toBe(true);
  });

  test("returns null policy gracefully", async () => {
    const provider = createMockDataProvider({
      getShippingPolicy: (vi.fn() as any).mockResolvedValue(null),
    });

    const result = await handleGetShippingPolicy(
      { merchant_domain: "test.myshopify.com" },
      mockConfig,
      provider
    );

    expect(result.isError).toBeUndefined();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.shipping_policy).toBeNull();
    expect(parsed.message).toBeTruthy();
  });

  test("returns shipping policy data", async () => {
    const provider = createMockDataProvider({
      getShippingPolicy: (vi.fn() as any).mockResolvedValue({
        free_shipping_threshold: 50,
        estimated_delivery_days: { min: 3, max: 7 },
        shipping_cost: 5.99,
        international_available: true,
        carriers: ["USPS", "FedEx"],
        restrictions: ["No PO boxes"],
      }),
    });

    const result = await handleGetShippingPolicy(
      { merchant_domain: "test.myshopify.com" },
      mockConfig,
      provider
    );

    expect(result.isError).toBeUndefined();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.shipping_policy.free_shipping_threshold).toBe(50);
    expect(parsed.shipping_policy.estimated_delivery.min_days).toBe(3);
    expect(parsed.shipping_policy.carriers).toContain("USPS");
  });
});

// ─── get_return_policy Handler Tests ───────────────────────────────────

describe("handleGetReturnPolicy", () => {
  test("returns validation error on invalid input", async () => {
    const result = await handleGetReturnPolicy({}, mockConfig, null);
    expect(result.isError).toBe(true);
  });

  test("returns error when getReturnPolicy not available", async () => {
    const provider = createMockDataProvider();
    const result = await handleGetReturnPolicy(
      { merchant_domain: "test.myshopify.com" },
      mockConfig,
      provider
    );
    expect(result.isError).toBe(true);
  });

  test("returns null policy gracefully", async () => {
    const provider = createMockDataProvider({
      getReturnPolicy: (vi.fn() as any).mockResolvedValue(null),
    });

    const result = await handleGetReturnPolicy(
      { merchant_domain: "test.myshopify.com" },
      mockConfig,
      provider
    );

    expect(result.isError).toBeUndefined();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.return_policy).toBeNull();
  });

  test("returns UCP-mapped return policy", async () => {
    const provider = createMockDataProvider({
      getReturnPolicy: (vi.fn() as any).mockResolvedValue({
        return_window_days: 30,
        refund_type: "full",
        conditions_required: ["unused", "original packaging"],
        return_shipping_paid_by: "seller",
        restocking_fee_percent: 0,
        non_returnable_items: ["sale items"],
        applicable_country_iso: "US",
      }),
    });

    const result = await handleGetReturnPolicy(
      { merchant_domain: "test.myshopify.com" },
      mockConfig,
      provider
    );

    expect(result.isError).toBeUndefined();
    const parsed = JSON.parse(result.content[0].text);
    // UCP mapped fields
    expect(parsed.return_policy.returnPolicyCategory).toBe("MerchantReturnFiniteReturnWindow");
    expect(parsed.return_policy.merchantReturnDays).toBe(30);
    expect(parsed.return_policy.refundType).toBe("FullRefund");
    expect(parsed.return_policy.returnFees).toBe("FreeReturn");
    expect(parsed.return_policy.applicableCountry).toBe("US");
    // Raw policy also included
    expect(parsed.raw_policy.return_window_days).toBe(30);
    expect(parsed.raw_policy.refund_type).toBe("full");
  });

  test("handles return policy with restocking fee", async () => {
    const provider = createMockDataProvider({
      getReturnPolicy: (vi.fn() as any).mockResolvedValue({
        return_window_days: 14,
        refund_type: "store_credit",
        conditions_required: [],
        return_shipping_paid_by: "customer",
        restocking_fee_percent: 15,
        non_returnable_items: [],
        applicable_country_iso: "FR",
      }),
    });

    const result = await handleGetReturnPolicy(
      { merchant_domain: "test.myshopify.com" },
      mockConfig,
      provider
    );

    expect(result.isError).toBeUndefined();
    const parsed = JSON.parse(result.content[0].text);
    expect(parsed.return_policy.refundType).toBe("StoreCreditRefund");
    expect(parsed.return_policy.returnFees).toBe("RestockingFee");
    expect(parsed.return_policy.applicableCountry).toBe("FR");
  });
});
