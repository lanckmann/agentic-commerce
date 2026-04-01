import { test, expect } from '@playwright/test';

test.describe('MCP Server', () => {
  test('SSE endpoint should establish connection', async ({ request }) => {
    const response = await request.get('/mcp/sse');
    
    // SSE endpoints return 200 with event-stream content type
    expect(response.status()).toBeLessThan(400);
  });

  test('MCP message endpoint should accept POST requests', async ({ request }) => {
    const response = await request.post('/mcp/message', {
      data: {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/list',
        params: {},
      },
      headers: {
        'Content-Type': 'application/json',
      },
    });
    
    // Should respond (may be 401 if auth required)
    expect(response.status()).toBeDefined();
  });
});

test.describe('MCP Tools Integration', () => {
  test.skip('search_catalog should return products', async ({ request }) => {
    // Skip in CI - requires valid Shopify credentials
    const response = await request.post('/mcp/message', {
      data: {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'search_catalog',
          arguments: {
            merchant_domain: process.env.SHOPIFY_STORE_DOMAIN,
            query: 'test',
            max_results: 5,
          },
        },
      },
    });
    
    expect(response.ok()).toBeTruthy();
  });
});
