/**
 * K6 Performance Tests — Shared Configuration
 * ============================================
 * Centralized configuration for all performance test scenarios
 */

// ─── Environment Configuration ───────────────────────────────────────────────
var baseUrl = __ENV.BASE_URL || 'http://localhost:3000';
var apiKey = __ENV.API_KEY || '';
var merchantShop = __ENV.MERCHANT_SHOP || 'test-store.myshopify.com';

export var config = {
  baseUrl: baseUrl,
  apiKey: apiKey,
  merchantShop: merchantShop
};

// ─── Performance Thresholds ──────────────────────────────────────────────────
export var thresholds = {
  http_req_duration: ['p(95)<500', 'p(99)<1000'],
  http_req_failed: ['rate<0.01'],
  checks: ['rate>0.99'],
  iteration_duration: ['p(95)<2000']
};

// ─── Endpoint Definitions ────────────────────────────────────────────────────
var searchBody = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'tools/call',
  params: {
    name: 'search_catalog',
    arguments: {
      query: 'shoes',
      limit: 10
    }
  }
});

var checkoutBody = JSON.stringify({
  jsonrpc: '2.0',
  id: 2,
  method: 'tools/call',
  params: {
    name: 'create_checkout',
    arguments: {
      items: [
        { variantId: 'gid://shopify/ProductVariant/123456', quantity: 1 }
      ]
    }
  }
});

export var endpoints = {
  health: {
    method: 'GET',
    path: '/health',
    name: 'Health Check'
  },
  llmsTxt: {
    method: 'GET',
    path: '/llms.txt',
    name: 'LLMs.txt'
  },
  mcpSearchCatalog: {
    method: 'POST',
    path: '/mcp/message',
    name: 'MCP Search Catalog',
    body: searchBody
  },
  mcpCreateCheckout: {
    method: 'POST',
    path: '/mcp/message',
    name: 'MCP Create Checkout',
    body: checkoutBody
  },
  dashboardStats: {
    method: 'GET',
    path: '/api/dashboard/stats',
    name: 'Dashboard Stats'
  }
};

// ─── Default Headers ─────────────────────────────────────────────────────────
export function getHeaders() {
  var headers = {
    'Content-Type': 'application/json',
    'Accept': 'application/json'
  };
  
  if (config.apiKey) {
    headers['Authorization'] = 'Bearer ' + config.apiKey;
  }
  
  return headers;
}

// ─── Scenario Configurations ─────────────────────────────────────────────────
export var scenarios = {
  smoke: {
    executor: 'constant-vus',
    vus: 1,
    duration: '30s'
  },
  load: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [
      { duration: '1m', target: 50 },
      { duration: '3m', target: 50 },
      { duration: '1m', target: 0 }
    ]
  },
  stress: {
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [
      { duration: '1m', target: 50 },
      { duration: '1m', target: 100 },
      { duration: '1m', target: 200 },
      { duration: '1m', target: 200 },
      { duration: '1m', target: 0 }
    ]
  },
  soak: {
    executor: 'constant-vus',
    vus: 20,
    duration: '30m'
  }
};
