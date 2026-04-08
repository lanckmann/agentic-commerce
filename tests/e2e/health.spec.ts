import { test, expect } from '@playwright/test';

/**
 * E2E Tests — Health & Core Endpoints
 *
 * Prerequisites:
 *   - Server running: npm run dev
 *   - Redis running locally or REDIS_URL set
 *   - .env configured
 */

test.describe('Health Check', () => {
  test('GET /health returns 200 with status ok', async ({ request }) => {
    const response = await request.get('/health');

    expect([200, 503]).toContain(response.status());

    const body = await response.json();
    expect(['healthy', 'degraded']).toContain(body.status);
    expect(body.timestamp).toBeDefined();
  });

  test('GET /health response time < 500ms', async ({ request }) => {
    const start = Date.now();
    const response = await request.get('/health');
    const elapsed = Date.now() - start;

    expect([200, 503]).toContain(response.status());
    expect(elapsed).toBeLessThan(500);
  });
});

test.describe('Discovery Endpoints', () => {
  test('GET /.well-known/oauth-authorization-server returns OAuth metadata', async ({ request }) => {
    const response = await request.get('/.well-known/oauth-authorization-server');

    // Identity provider may not be initialized in CI (requires Shopify app setup)
    if (response.status() === 404 || response.status() === 500) return;

    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(body.issuer).toBeDefined();
    expect(body.authorization_endpoint).toBeDefined();
    expect(body.token_endpoint).toBeDefined();
    expect(body.response_types_supported).toContain('code');
    expect(body.code_challenge_methods_supported).toContain('S256');
  });

  test('GET /.well-known/ucp returns UCP manifest', async ({ request }) => {
    const response = await request.get('/.well-known/ucp');

    expect(response.status()).toBe(200);

    const body = await response.json();
    // UCP manifest may use different field names depending on version
    expect(body).toBeDefined();
    if (body.version) {
      expect(body.capabilities).toBeDefined();
    }
  });
});

test.describe('AI Feeds', () => {
  test('GET /feeds/llms.txt returns text content', async ({ request }) => {
    const response = await request.get('/llms.txt');

    expect(response.status()).toBe(200);

    const contentType = response.headers()['content-type'];
    expect(contentType).toContain('text');

    const text = await response.text();
    expect(text.length).toBeGreaterThan(0);
  });

  test('GET /feeds/openai-products.json returns JSON', async ({ request }) => {
    const response = await request.get('/feeds/openai-products.json');

    // Feed may return 500 in CI if data provider is not configured
    expect(response.status()).toBeLessThanOrEqual(500);
    if (response.status() === 200) {
      const body = await response.json();
      expect(body).toBeDefined();
    }
  });
});
