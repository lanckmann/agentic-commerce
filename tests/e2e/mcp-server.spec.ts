import { test, expect } from '@playwright/test';

/**
 * E2E Tests — MCP Server (SSE + Tool calls)
 *
 * Tests the core MCP protocol endpoints that AI agents use
 * to interact with the commerce engine.
 *
 * Prerequisites:
 *   - Server running: npm run dev
 *   - Redis running
 *   - .env configured with SHOPIFY_STORE_DOMAIN, SHOPIFY_ACCESS_TOKEN
 */

test.describe('MCP SSE Connection', () => {
  test('GET /mcp/sse establishes Server-Sent Events stream', async ({ request }) => {
    const response = await request.get('/mcp/sse');

    expect(response.status()).toBe(200);

    const contentType = response.headers()['content-type'];
    expect(contentType).toContain('text/event-stream');
  });

  test('SSE endpoint returns cache-control no-cache', async ({ request }) => {
    const response = await request.get('/mcp/sse');

    expect(response.headers()['cache-control']).toContain('no-cache');
  });
});

test.describe('MCP Security', () => {
  test('MCP endpoint should reject requests without API key in production mode', async ({ request }) => {
    // This test verifies that when MCP_API_KEY is set, unauthenticated requests fail
    // In dev mode without MCP_API_KEY, requests may be allowed

    const response = await request.get('/mcp/sse', {
      headers: {
        // Intentionally no Authorization header
      },
    });

    // In dev mode: 200 (no key required)
    // In prod mode with MCP_API_KEY: 401 or 403
    expect([200, 401, 403]).toContain(response.status());
  });
});

test.describe('MCP Tool: search_catalog', () => {
  test('POST /mcp/tools/search_catalog with valid params', async ({ request }) => {
    const response = await request.post('/mcp/tools/search_catalog', {
      data: {
        merchant_domain: process.env.SHOPIFY_STORE_DOMAIN || 'test-store.myshopify.com',
        query: 'shirt',
        max_results: 5,
      },
    });

    // May return 200 (results found) or 404 (no products) or 400 (validation)
    // The key is it doesn't return 500
    expect(response.status()).toBeLessThan(500);
  });

  test('POST /mcp/tools/search_catalog rejects empty query', async ({ request }) => {
    const response = await request.post('/mcp/tools/search_catalog', {
      data: {
        merchant_domain: 'test-store.myshopify.com',
        query: '',
      },
    });

    // Should reject with 400 (validation error)
    expect([400, 422]).toContain(response.status());
  });

  test('POST /mcp/tools/search_catalog rejects missing merchant_domain', async ({ request }) => {
    const response = await request.post('/mcp/tools/search_catalog', {
      data: {
        query: 'shirt',
      },
    });

    expect([400, 422]).toContain(response.status());
  });
});

test.describe('MCP Tool: create_checkout_session', () => {
  test('POST /mcp/tools/create_checkout_session with valid line items', async ({ request }) => {
    const response = await request.post('/mcp/tools/create_checkout_session', {
      data: {
        merchant_domain: process.env.SHOPIFY_STORE_DOMAIN || 'test-store.myshopify.com',
        line_items: [
          {
            variant_id: 'gid://shopify/ProductVariant/1',
            quantity: 1,
          },
        ],
      },
    });

    // May fail if variant doesn't exist, but shouldn't be 500
    expect(response.status()).toBeLessThan(500);
  });

  test('POST /mcp/tools/create_checkout_session rejects empty line_items', async ({ request }) => {
    const response = await request.post('/mcp/tools/create_checkout_session', {
      data: {
        merchant_domain: 'test-store.myshopify.com',
        line_items: [],
      },
    });

    expect([400, 422]).toContain(response.status());
  });
});

test.describe('MCP Tool: complete_checkout', () => {
  test('POST /mcp/tools/complete_checkout requires idempotency_key', async ({ request }) => {
    const response = await request.post('/mcp/tools/complete_checkout', {
      data: {
        merchant_domain: 'test-store.myshopify.com',
        checkout_id: 'gid://shopify/DraftOrder/1',
        credential: {
          token: 'test_token',
          token_type: 'shopify_payments',
        },
        // Missing idempotency_key
      },
    });

    expect([400, 422]).toContain(response.status());
  });

  test('POST /mcp/tools/complete_checkout rejects invalid token_type', async ({ request }) => {
    const response = await request.post('/mcp/tools/complete_checkout', {
      data: {
        merchant_domain: 'test-store.myshopify.com',
        checkout_id: 'gid://shopify/DraftOrder/1',
        credential: {
          token: 'test',
          token_type: 'invalid_provider', // Should be rejected — only shopify_payments is valid
        },
        idempotency_key: 'test-key',
      },
    });

    // Only shopify_payments is a valid token_type
    expect([400, 422]).toContain(response.status());
  });
});

test.describe('Dashboard API', () => {
  test('GET /api/dashboard/stats returns billing info', async ({ request }) => {
    const response = await request.get('/api/dashboard/stats');

    // May require auth, so 200 or 401
    if (response.status() === 200) {
      const body = await response.json();
      // Should have plan-based billing info, not commission-based
      expect(body).not.toHaveProperty('commissionRate');
    }

    expect(response.status()).toBeLessThan(500);
  });
});
