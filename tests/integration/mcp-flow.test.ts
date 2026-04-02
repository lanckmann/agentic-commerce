/**
 * MCP End-to-End Flow Integration Tests
 * ──────────────────────────────────────
 * Tests the complete AI agent flow:
 *   SSE connect → search_catalog → create_checkout_session → complete_checkout
 *
 * Uses a real Express server (via createMCPServer().start()) with mocked
 * Shopify API and Redis to validate the full request/response chain.
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";
import crypto from "crypto";
import http from "http";

// ─── Generate RSA key pair for AP2 token signing ────────────────────────
const { publicKey: AP2_PUBLIC_KEY, privateKey: AP2_PRIVATE_KEY } =
  crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });

// ─── Test Constants ─────────────────────────────────────────────────────
const TEST_MCP_API_KEY = "test-mcp-api-key-for-integration";
const TEST_MERCHANT_DOMAIN = "test-store.myshopify.com";
const TEST_AGENT_ID = "integration-test-agent";

// ─── Mock Redis ─────────────────────────────────────────────────────────
let mockRedisStore: Record<string, unknown> = {};

const createMockRedisStoreObj = (prefix: string) => ({
  get: vi.fn().mockImplementation(async (key: string) =>
    mockRedisStore[`${prefix}:${key}`] ?? null
  ),
  set: vi.fn().mockImplementation(async (key: string, value: unknown) => {
    mockRedisStore[`${prefix}:${key}`] = value;
  }),
  setNX: vi.fn().mockImplementation(async (key: string, value: unknown) => {
    const fullKey = `${prefix}:${key}`;
    if (mockRedisStore[fullKey] !== undefined) return false;
    mockRedisStore[fullKey] = value;
    return true;
  }),
  delete: vi.fn().mockImplementation(async (key: string) => {
    delete mockRedisStore[`${prefix}:${key}`];
    return true;
  }),
  exists: vi.fn().mockImplementation(async (key: string) =>
    mockRedisStore[`${prefix}:${key}`] !== undefined
  ),
});

// ─── Module-level mocks (all transitive deps of mcpServer.ts) ──────────

vi.mock("../../src/cache/redisClient.js", () => ({
  RedisStore: vi.fn().mockImplementation(function(this: any, prefix: string) {
    const store = createMockRedisStoreObj(prefix);
    this.get = store.get;
    this.set = store.set;
    this.setNX = store.setNX;
    this.delete = store.delete;
    this.exists = store.exists;
  }),
  getRedisClient: vi.fn().mockReturnValue(null),
  closeRedisConnection: vi.fn().mockResolvedValue(undefined),
  _setDomainClientResolver: vi.fn(),
  idempotencyStore: createMockRedisStoreObj("idempotency"),
  oauthCodeStore: createMockRedisStoreObj("oauth"),
  accessTokenStore: createMockRedisStoreObj("token"),
  feedCacheStore: createMockRedisStoreObj("feed"),
  partnerConfigStore: createMockRedisStoreObj("partner"),
  semanticIndexStore: createMockRedisStoreObj("semantic"),
  TTL: {
    OAUTH_CODE: 600, ACCESS_TOKEN: 3600, FEED_CACHE: 900,
    SESSION: 86400, PARTNER_CONFIG: 3600, IDEMPOTENCY: 86400, SEMANTIC_INDEX: 604800,
  },
}));

vi.mock("../../src/services/merchantRegistry.js", () => ({
  registerMerchant: vi.fn().mockResolvedValue(undefined),
  unregisterMerchant: vi.fn().mockResolvedValue(undefined),
  getMerchantRecord: vi.fn().mockImplementation(async (domain: string) => {
    if (domain === TEST_MERCHANT_DOMAIN) {
      return {
        credentials: {
          storeDomain: TEST_MERCHANT_DOMAIN,
          accessToken: "shpat_test",
          storefrontAccessToken: "storefront_test",
          apiVersion: "2025-01",
        },
        authorizedAgentIds: [],
        enabled: true,
        registeredAt: new Date().toISOString(),
      };
    }
    return null;
  }),
  bindSessionToMerchants: vi.fn().mockResolvedValue(undefined),
  unbindSession: vi.fn().mockResolvedValue(undefined),
  getSessionBinding: vi.fn().mockImplementation(async (sessionId: string) => ({
    sessionId,
    authorizedMerchants: [TEST_MERCHANT_DOMAIN],
    agentId: TEST_AGENT_ID,
    boundAt: new Date().toISOString(),
  })),
  authorizeMerchantAccess: vi.fn().mockResolvedValue({ authorized: true }),
  getShopifyClientForMerchant: vi.fn(),
  seedMerchantFromEnv: vi.fn().mockResolvedValue(undefined),
  isMerchantAuthEnforced: vi.fn().mockReturnValue(false),
  evictClientFromPool: vi.fn(),
  clearClientPool: vi.fn(),
  getCircuitBreakerMetrics: vi.fn().mockReturnValue({}),
  getMerchantCircuitBreakerMetrics: vi.fn().mockReturnValue(null),
  migrateUnencryptedMerchants: vi.fn().mockResolvedValue({ migrated: 0, errors: [] }),
  MerchantAuthResult: {},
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
  sendWelcomeEmail: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../src/services/recommendationAnalytics.js", () => ({
  recordRecommendationShown: vi.fn().mockResolvedValue(undefined),
  recordRecommendationToCart: vi.fn().mockResolvedValue(undefined),
  recordRecommendationConverted: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../src/lib/telemetry.js", () => ({
  withSpan: vi.fn().mockImplementation((_name: string, fn: () => any) => fn()),
  recordMcpToolLatency: vi.fn(),
  recordMcpRequest: vi.fn(),
  recordCheckoutAttempt: vi.fn(),
  initTelemetry: vi.fn(),
  shutdownTelemetry: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../src/services/sloService.js", () => ({
  recordMcpToolLatency: vi.fn(),
  recordMcpRequest: vi.fn(),
  recordCheckoutAttempt: vi.fn(),
  getSloReport: vi.fn().mockReturnValue({}),
  startSLOAlertLoop: vi.fn(),
}));

vi.mock("../../src/feeds/feedGenerator.js", () => ({
  getCachedFeed: vi.fn().mockResolvedValue(null),
  setCachedFeed: vi.fn().mockResolvedValue(undefined),
  shouldUseAsyncGeneration: vi.fn().mockReturnValue(false),
  getLastBackgroundFeed: vi.fn().mockReturnValue(null),
  isBackgroundGenerationInProgress: vi.fn().mockReturnValue(false),
  generateFeedAsync: vi.fn(),
  generateOpenAIFeed: vi.fn().mockReturnValue({ items: [] }),
  generateLlmsTxt: vi.fn().mockReturnValue("# LLMs.txt\nTest store"),
  MerchantDirectives: {},
}));

vi.mock("../../src/services/catalogAuditor.js", () => ({
  triggerCatalogAuditAsync: vi.fn(),
}));

vi.mock("../../src/lib/featureFlags.js", () => ({
  isFeatureEnabled: vi.fn().mockReturnValue(false),
  getFeatureFlags: vi.fn().mockReturnValue({}),
}));

vi.mock("../../src/semanticEngine.js", () => ({
  createSemanticEngine: vi.fn().mockReturnValue(null),
}));

vi.mock("../../src/services/redisCatalogProvider.js", () => ({
  createRedisCatalogProvider: vi.fn().mockReturnValue({
    searchProducts: vi.fn().mockResolvedValue([]),
    getProductUrl: vi.fn().mockReturnValue(""),
  }),
}));

vi.mock("../../src/webhooks/billingWebhook.js", () => ({
  setupBillingWebhook: vi.fn(),
}));

vi.mock("../../src/shopifyApp.js", () => ({
  createShopifyApp: vi.fn().mockReturnValue({
    api: {},
    auth: { begin: vi.fn(), callback: vi.fn() },
    validateAuthenticatedSession: vi.fn().mockReturnValue((_req: any, _res: any, next: any) => next()),
    cspHeaders: vi.fn().mockReturnValue((_req: any, _res: any, next: any) => next()),
    processWebhooks: vi.fn().mockReturnValue((_req: any, _res: any, next: any) => next()),
  }),
  ensureBilling: vi.fn().mockResolvedValue(undefined),
  BILLING_PLANS: {},
  gdprWebhookHandlers: {},
}));

vi.mock("../../src/mcp/a2aHandlers.js", () => ({
  handleA2AMessage: vi.fn().mockResolvedValue({}),
  getA2ACapabilities: vi.fn().mockReturnValue({}),
}));

vi.mock("../../src/routes/dashboardRoutes.js", () => ({
  setupDashboardRoutes: vi.fn(),
}));

vi.mock("../../src/routes/adminRoutes.js", () => ({
  setupAdminRoutes: vi.fn(),
}));

vi.mock("../../src/services/scheduledTasksService.js", () => ({
  initializeDefaultTasks: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../src/errors/index.js", () => ({
  NotFoundError: class extends Error { constructor(m: string) { super(m); this.name = "NotFoundError"; } },
  McpError: class extends Error { constructor(m: string) { super(m); this.name = "McpError"; } },
  AuthenticationError: class extends Error { constructor(m: string) { super(m); this.name = "AuthenticationError"; } },
  AuthorizationError: class extends Error { constructor(m: string) { super(m); this.name = "AuthorizationError"; } },
  ValidationError: class extends Error { constructor(m: string) { super(m); this.name = "ValidationError"; } },
}));

vi.mock("../../src/utils/logger.js", () => {
  const noop = () => {};
  const noopLogger = {
    info: noop, error: noop, warn: noop, debug: noop, fatal: noop, trace: noop, child: () => noopLogger,
  };
  return {
    logger: noopLogger,
    httpLogger: (_req: any, _res: any, next: any) => next(),
  };
});

vi.mock("../../src/middleware/tracing.js", () => ({
  requestTracing: vi.fn().mockReturnValue((_req: any, _res: any, next: any) => next()),
}));

// ─── Import MCP Server and Transport (after all mocks) ───────────────────
const { createMCPCatalogServer: createMCPServer } = await import("../../src/mcp/mcpServer.js");
const { createTransportManager } = await import("../../src/mcp/mcpTransport.js");
const { default: express } = await import("express");

// ─── Mock Data ──────────────────────────────────────────────────────────

const MOCK_PRODUCTS = [
  {
    semanticOutput: {
      productName: "Blue Cotton T-Shirt",
      category: "Apparel",
      seoDescription: "Comfortable blue cotton t-shirt",
      targetAudience: "Adults",
      keyFeatures: ["100% cotton", "Machine washable"],
      uniqueSellingPoints: ["Eco-friendly dye"],
      suggestedUseCase: "Casual wear",
      comparableProducts: [],
      marketPositioning: "mid-range",
      sustainabilityScore: 7,
    },
    rawPrice: "29.99",
    productId: "gid://shopify/Product/100001",
    barcode: "1234567890123",
  },
];

const MOCK_CART_RESPONSE = {
  id: "gid://shopify/Cart/test-cart-123",
  checkoutUrl: "https://test-store.myshopify.com/cart/c/test-cart-123",
  lines: {
    edges: [{
      node: {
        id: "gid://shopify/CartLine/1",
        quantity: 2,
        merchandise: {
          id: "gid://shopify/ProductVariant/V100001",
          title: "Medium / Blue",
          product: { title: "Blue Cotton T-Shirt" },
        },
        cost: {
          amountPerQuantity: { amount: "29.99", currencyCode: "USD" },
          totalAmount: { amount: "59.98", currencyCode: "USD" },
        },
      },
    }],
  },
  cost: {
    subtotalAmount: { amount: "59.98", currencyCode: "USD" },
    totalAmount: { amount: "64.78", currencyCode: "USD" },
    totalTaxAmount: { amount: "4.80", currencyCode: "USD" },
  },
  totalQuantity: 2,
};

const MOCK_COMPLETE_CHECKOUT = {
  orderId: "gid://shopify/Order/ORD-9999",
  orderName: "#9999",
  status: "success" as const,
  statusPageUrl: "https://test-store.myshopify.com/orders/ORD-9999/authenticate",
  totals: {
    subtotal: { amount: "59.98", currencyCode: "USD" },
    tax: { amount: "4.80", currencyCode: "USD" },
    total: { amount: "64.78", currencyCode: "USD" },
  },
  transactionId: "txn_test_001",
};

// ─── Helpers ────────────────────────────────────────────────────────────

function createAP2Token(agentId = TEST_AGENT_ID): string {
  const token = crypto.randomUUID();
  const timestamp = Date.now();
  const dataToSign = `${token}:${timestamp}:${agentId}`;
  const signer = crypto.createSign("SHA256");
  signer.update(dataToSign);
  signer.end();
  const signature = signer.sign(AP2_PRIVATE_KEY, "base64");
  return Buffer.from(JSON.stringify({ token, signature, timestamp, agent_id: agentId })).toString("base64");
}

function connectSSE(
  server: http.Server,
  headers: Record<string, string> = {},
  queryParams: Record<string, string> = {}
): Promise<{ sessionId: string; response: http.IncomingMessage; req: http.ClientRequest }> {
  return new Promise((resolve, reject) => {
    const addr = server.address() as { port: number };
    const qs = new URLSearchParams(queryParams).toString();
    const path = `/mcp/sse${qs ? `?${qs}` : ""}`;
    const req = http.request(
      { hostname: "127.0.0.1", port: addr.port, path, method: "GET", headers: { Accept: "text/event-stream", ...headers } },
      (res) => {
        const sessionId = res.headers["x-session-id"] as string;
        if (res.statusCode === 200 && sessionId) {
          resolve({ sessionId, response: res, req });
        } else {
          let body = "";
          res.on("data", (chunk) => (body += chunk));
          res.on("end", () => reject({ statusCode: res.statusCode, body, headers: res.headers }));
        }
      }
    );
    req.on("error", reject);
    req.end();
  });
}

function sendMCPMessage(
  server: http.Server,
  sessionId: string,
  method: string,
  params: Record<string, unknown>
): Promise<{ statusCode: number; body: string; headers: http.IncomingMessage["headers"] }> {
  return new Promise((resolve, reject) => {
    const addr = server.address() as { port: number };
    const payload = JSON.stringify({ jsonrpc: "2.0", id: crypto.randomInt(1, 999999), method, params });
    const req = http.request(
      {
        hostname: "127.0.0.1", port: addr.port, path: "/mcp/message", method: "POST",
        headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload), "X-Session-Id": sessionId },
      },
      (res) => {
        let body = "";
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => resolve({ statusCode: res.statusCode!, body, headers: res.headers }));
      }
    );
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// TEST SUITE
// ═══════════════════════════════════════════════════════════════════════════

describe("MCP End-to-End Flow Integration", () => {
  let server: http.Server;
  let sseConnections: http.ClientRequest[] = [];
  let mcpInternalServer: ReturnType<ReturnType<typeof createMCPServer>["getServer"]>;

  beforeAll(async () => {
    process.env.MCP_API_KEY = TEST_MCP_API_KEY;
    process.env.AP2_PUBLIC_KEY = AP2_PUBLIC_KEY;
    process.env.SHOPIFY_STORE_DOMAIN = TEST_MERCHANT_DOMAIN;
    process.env.SHOPIFY_ACCESS_TOKEN = "shpat_test";
    process.env.SHOPIFY_STOREFRONT_ACCESS_TOKEN = "storefront_test";
    process.env.NODE_ENV = "test";
    process.env.LOG_LEVEL = "silent";

    const mcpServer = createMCPServer({
      serverName: "integration-test-server",
      serverVersion: "1.0.0-test",
      storeBaseUrl: `https://${TEST_MERCHANT_DOMAIN}`,
      defaultCurrency: "USD",
      port: 0,
    });

    mcpServer.setDataProvider({
      searchProducts: vi.fn().mockImplementation(
        async (_domain: string, _query: string, maxResults: number) =>
          MOCK_PRODUCTS.slice(0, maxResults)
      ),
      getProductUrl: vi.fn().mockImplementation(
        (_domain: string, productId: string) =>
          `https://${TEST_MERCHANT_DOMAIN}/products/${productId}`
      ),
      getActivePromotions: vi.fn().mockResolvedValue([
        { code: "SAVE10", description: "10% off", value: "10%" },
      ]),
    });

    mcpServer.setCheckoutProvider({
      createCart: vi.fn().mockResolvedValue(MOCK_CART_RESPONSE),
      completeCheckoutWithToken: vi.fn().mockResolvedValue(MOCK_COMPLETE_CHECKOUT),
    });

    mcpInternalServer = mcpServer.getServer();

    // Build Express app with MCP transport routes (mcpServer has no .start())
    const app = express();
    const transportManager = createTransportManager();
    transportManager.setupSSERoute(app, mcpInternalServer);
    transportManager.setupMessageRoute(app, mcpInternalServer);

    server = app.listen(0);
    await new Promise<void>((resolve) => server.on("listening", resolve));
  });

  afterEach(async () => {
    for (const req of sseConnections) req.destroy();
    sseConnections = [];
    mockRedisStore = {};
    // Close the MCP protocol server's transport so the next test can reconnect
    try { await mcpInternalServer.close(); } catch { /* ignore if not connected */ }
  });

  afterAll(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  // ─── TEST 1: SSE connect + search catalog ─────────────────────────────
  test("1 · Agent connects via SSE and searches catalog", async () => {
    const { sessionId, req } = await connectSSE(
      server,
      { Authorization: `Bearer ${TEST_MCP_API_KEY}` },
      { merchant_domain: TEST_MERCHANT_DOMAIN, agent_id: TEST_AGENT_ID }
    );
    sseConnections.push(req);

    expect(sessionId).toBeDefined();
    expect(sessionId).toMatch(/^session_/);

    const result = await sendMCPMessage(server, sessionId, "tools/call", {
      name: "search_catalog",
      arguments: {
        merchant_domain: TEST_MERCHANT_DOMAIN,
        query: "blue shirt",
        max_results: 10,
      },
    });

    // MCP SDK processes the tool call — HTTP returns 200 or 202
    expect([200, 202]).toContain(result.statusCode);
  });

  // ─── TEST 2: Create checkout session ──────────────────────────────────
  test("2 · Agent creates checkout session with cart", async () => {
    const { sessionId, req } = await connectSSE(
      server,
      { Authorization: `Bearer ${TEST_MCP_API_KEY}` },
      { merchant_domain: TEST_MERCHANT_DOMAIN, agent_id: TEST_AGENT_ID }
    );
    sseConnections.push(req);

    const result = await sendMCPMessage(server, sessionId, "tools/call", {
      name: "create_checkout_session",
      arguments: {
        merchant_domain: TEST_MERCHANT_DOMAIN,
        line_items: [{ variant_id: "gid://shopify/ProductVariant/V100001", quantity: 2 }],
      },
    });

    expect([200, 202]).toContain(result.statusCode);
  });

  // ─── TEST 3: Complete checkout with AP2 token ─────────────────────────
  test("3 · Agent completes checkout with AP2 token and idempotency key", async () => {
    const { sessionId, req } = await connectSSE(
      server,
      { Authorization: `Bearer ${TEST_MCP_API_KEY}` },
      { merchant_domain: TEST_MERCHANT_DOMAIN, agent_id: TEST_AGENT_ID }
    );
    sseConnections.push(req);

    const result = await sendMCPMessage(server, sessionId, "tools/call", {
      name: "complete_checkout",
      arguments: {
        merchant_domain: TEST_MERCHANT_DOMAIN,
        checkout_id: "gid://shopify/Cart/test-cart-123",
        credential: { token: createAP2Token(TEST_AGENT_ID), token_type: "ap2_mandate" },
        idempotency_key: crypto.randomUUID(),
      },
    });

    expect([200, 202]).toContain(result.statusCode);
  });

  // ─── TEST 4: Unauthorized agent rejected ──────────────────────────────
  test("4 · Unauthorized agent is rejected without MCP API key", async () => {
    try {
      await connectSSE(server, {}, { merchant_domain: TEST_MERCHANT_DOMAIN });
      throw new Error("Expected 401 rejection");
    } catch (error: any) {
      expect(error.statusCode).toBe(401);
      const body = JSON.parse(error.body);
      expect(body.error).toContain("Unauthorized");
    }
  });

  // ─── TEST 5: Rate-limited agent gets 429 ──────────────────────────────
  test("5 · Rate limited agent gets 429 after exceeding limit", async () => {
    const { sessionId, req } = await connectSSE(
      server,
      { Authorization: `Bearer ${TEST_MCP_API_KEY}` },
      { merchant_domain: TEST_MERCHANT_DOMAIN, agent_id: TEST_AGENT_ID }
    );
    sseConnections.push(req);

    let got429 = false;
    let retryAfterHeader: string | undefined;

    const sendRequest = () =>
      sendMCPMessage(server, sessionId, "tools/call", {
        name: "search_catalog",
        arguments: { merchant_domain: TEST_MERCHANT_DOMAIN, query: "test", max_results: 1 },
      });

    // Fire requests in parallel batches to exceed the 100 req/min limit
    const BATCH_SIZE = 25;
    const TOTAL = 110;
    let sent = 0;

    for (let b = 0; b < Math.ceil(TOTAL / BATCH_SIZE) && !got429; b++) {
      const count = Math.min(BATCH_SIZE, TOTAL - sent);
      const results = await Promise.all(Array.from({ length: count }, () => sendRequest()));
      sent += count;
      for (const r of results) {
        if (r.statusCode === 429) {
          got429 = true;
          retryAfterHeader = r.headers["retry-after"] as string | undefined;
          break;
        }
      }
    }

    expect(got429).toBe(true);
    expect(retryAfterHeader).toBeDefined();
  }, 30000);
});
