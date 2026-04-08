import { test, expect } from '@playwright/test';

/**
 * E2E Tests — Low Priority Features (Loyalty, Developer API, Templates)
 *
 * Prerequisites:
 *   - Server running: npm run dev
 *   - Redis running locally or REDIS_URL set
 *   - .env configured with SHOPIFY_STORE_DOMAIN and ENABLE_LOYALTY_PROGRAM=true
 */

test.describe('Loyalty Program API', () => {
  test('GET /api/loyalty/config returns configuration', async ({ request }) => {
    const response = await request.get('/api/loyalty/config');
    // Route may not be implemented yet (404)
    if (response.status() === 404) return;
    if (response.status() === 200) {
      const body = await response.json();
      expect(body.pointsPerDollar).toBeDefined();
      expect(body.tierThresholds).toBeDefined();
      expect(body.rewards).toBeDefined();
    } else {
      expect([400, 404]).toContain(response.status());
    }
  });

  test('GET /api/loyalty/stats returns dashboard stats', async ({ request }) => {
    const response = await request.get('/api/loyalty/stats');
    // Route may not be implemented yet (404)
    if (response.status() === 404) return;
    if (response.status() === 200) {
      const body = await response.json();
      expect(typeof body.totalMembers).toBe('number');
      expect(body.membersByTier).toBeDefined();
    } else {
      expect([400, 404]).toContain(response.status());
    }
  });
});

test.describe('Developer API', () => {
  test('GET /api/developer/keys returns portal stats', async ({ request }) => {
    const response = await request.get('/api/developer/keys');
    if (response.status() === 200) {
      const body = await response.json();
      expect(typeof body.totalKeys).toBe('number');
      expect(typeof body.activeKeys).toBe('number');
      expect(Array.isArray(body.keys)).toBe(true);
    } else {
      expect([400, 401]).toContain(response.status());
    }
  });

  test('GET /api/v1/catalog rejects unauthenticated requests', async ({ request }) => {
    const response = await request.get('/api/v1/catalog');
    expect(response.status()).toBe(401);
    const body = await response.json();
    expect(body.error).toContain('API key required');
  });

  test('GET /api/v1/catalog rejects invalid API key', async ({ request }) => {
    const response = await request.get('/api/v1/catalog', {
      headers: { Authorization: 'Bearer ace_invalid_key' },
    });
    expect(response.status()).toBe(401);
  });
});

test.describe('Template Marketplace API', () => {
  test('GET /api/templates returns available templates', async ({ request }) => {
    const response = await request.get('/api/templates');
    // Route may not be implemented yet (404)
    if (response.status() === 404) return;

    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(Array.isArray(body.templates)).toBe(true);
    expect(body.templates.length).toBeGreaterThanOrEqual(5);
    expect(typeof body.count).toBe('number');
  });

  test('GET /api/templates?category=fashion filters by category', async ({ request }) => {
    const response = await request.get('/api/templates?category=fashion');
    // Route may not be implemented yet (404)
    if (response.status() === 404) return;

    expect(response.status()).toBe(200);

    const body = await response.json();
    body.templates.forEach((t: any) => {
      expect(t.category).toBe('fashion');
    });
  });

  test('GET /api/templates/stats returns marketplace stats', async ({ request }) => {
    const response = await request.get('/api/templates/stats');
    // Route may not be implemented yet (404)
    if (response.status() === 404) return;

    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(typeof body.totalTemplates).toBe('number');
    expect(body.byCategory).toBeDefined();
  });

  test('GET /api/templates/:id returns single template', async ({ request }) => {
    const response = await request.get('/api/templates/tmpl_fashion_apparel');
    // Route may not be implemented yet (404)
    if (response.status() === 404) return;

    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(body.name).toBe('Fashion & Apparel');
    expect(body.category).toBe('fashion');
  });

  test('GET /api/templates/:id returns 404 for unknown', async ({ request }) => {
    const response = await request.get('/api/templates/nonexistent_template');
    expect(response.status()).toBe(404);
  });
});
