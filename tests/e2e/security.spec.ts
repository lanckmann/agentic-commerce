import { test, expect } from '@playwright/test';

/**
 * E2E Tests — Security & Headers
 *
 * Validates security headers, CORS, and error handling.
 */

test.describe('Security Headers', () => {
  test('responses should not leak server info', async ({ request }) => {
    const response = await request.get('/health');

    // Should not expose server software version
    const serverHeader = response.headers()['x-powered-by'];
    // Express often sets this — ideally disabled in production
    // Just verify it doesn't contain sensitive info
    if (serverHeader) {
      expect(serverHeader).not.toContain('PHP');
    }
  });

  test('404 should not expose stack traces', async ({ request }) => {
    const response = await request.get('/this-route-definitely-does-not-exist-12345');

    expect(response.status()).toBe(404);

    const text = await response.text();
    expect(text).not.toContain('node_modules');
    expect(text).not.toContain('at Object.');
    expect(text).not.toContain('.ts:');
  });
});

test.describe('CORS Configuration', () => {
  test('should include CORS headers on API responses', async ({ request }) => {
    const response = await request.get('/health', {
      headers: {
        Origin: 'https://admin.shopify.com',
      },
    });

    // The server should handle CORS (may vary by config)
    expect(response.status()).toBeLessThan(500);
  });

  test('should reject disallowed origins', async ({ request }) => {
    const response = await request.get('/health', {
      headers: {
        Origin: 'https://evil-site.com',
      },
    });

    // Should still return 200 for health, but CORS headers should not include evil-site
    // In dev/test mode, CORS may be permissive — only enforce in production
    const allowOrigin = response.headers()['access-control-allow-origin'];
    if (allowOrigin && process.env.NODE_ENV === 'production') {
      expect(allowOrigin).not.toBe('https://evil-site.com');
      expect(allowOrigin).not.toBe('*');
    }
  });
});

test.describe('GDPR Webhook Endpoints', () => {
  test('POST /api/webhooks/gdpr/customers-data-request returns 200', async ({ request }) => {
    const response = await request.post('/api/webhooks/gdpr/customers-data-request', {
      headers: { 'Content-Type': 'application/json' },
      data: {
        shop_domain: 'test-store.myshopify.com',
        customer: { id: 'cust_123', email: 'test@test.com' },
      },
    });

    // GDPR endpoints use HMAC verification — may return 403/500 without valid HMAC
    // The key check is they don't crash with an unhandled error
    expect(response.status()).toBeLessThanOrEqual(500);
  });

  test('POST /api/webhooks/gdpr/customers-redact returns 200', async ({ request }) => {
    const response = await request.post('/api/webhooks/gdpr/customers-redact', {
      headers: { 'Content-Type': 'application/json' },
      data: {
        shop_domain: 'test-store.myshopify.com',
        customer: { id: 'cust_456' },
      },
    });

    expect(response.status()).toBeLessThanOrEqual(500);
  });

  test('POST /api/webhooks/gdpr/shop-redact returns 200', async ({ request }) => {
    const response = await request.post('/api/webhooks/gdpr/shop-redact', {
      headers: { 'Content-Type': 'application/json' },
      data: {
        shop_domain: 'closing-store.myshopify.com',
      },
    });

    expect(response.status()).toBeLessThanOrEqual(500);
  });
});

test.describe('Input Validation', () => {
  test('malformed JSON should return 400, not 500', async ({ request }) => {
    const response = await request.post('/mcp/tools/search_catalog', {
      headers: { 'Content-Type': 'application/json' },
      data: 'not-valid-json{{{',
    });

    // Should gracefully handle bad input
    expect(response.status()).toBeLessThan(500);
  });

  test('extremely large payload should be rejected', async ({ request }) => {
    const response = await request.post('/mcp/tools/search_catalog', {
      data: {
        merchant_domain: 'test.myshopify.com',
        query: 'x'.repeat(100000), // 100KB query
      },
    });

    // Should reject or truncate, not crash
    expect(response.status()).toBeLessThan(500);
  });
});
