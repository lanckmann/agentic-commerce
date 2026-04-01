import { test, expect } from '@playwright/test';

/**
 * E2E Tests — Analytics Funnel & A2A Inbox API
 *
 * Prerequisites:
 *   - Server running: npm run dev
 *   - Redis running locally or REDIS_URL set
 *   - .env configured with SHOPIFY_STORE_DOMAIN
 */

test.describe('Analytics Funnel API', () => {
  test('GET /api/analytics/funnel returns funnel summary', async ({ request }) => {
    const response = await request.get('/api/analytics/funnel?days=7');

    // May return 400 if shop is not configured, or 200 with data
    if (response.status() === 200) {
      const body = await response.json();
      expect(body.period).toBeDefined();
      expect(body.period.start).toBeDefined();
      expect(body.period.end).toBeDefined();
      expect(body.totals).toBeDefined();
      expect(typeof body.totals.ai_views).toBe('number');
      expect(typeof body.totals.ai_carts).toBe('number');
      expect(typeof body.totals.ai_orders).toBe('number');
      expect(typeof body.totals.total_revenue).toBe('number');
      expect(body.conversion_rates).toBeDefined();
      expect(body.daily).toBeDefined();
      expect(Array.isArray(body.daily)).toBe(true);
    } else {
      // Accepted: 400 if no shop domain configured
      expect(response.status()).toBe(400);
    }
  });

  test('GET /api/analytics/funnel defaults to 30 days', async ({ request }) => {
    const response = await request.get('/api/analytics/funnel');

    if (response.status() === 200) {
      const body = await response.json();
      // Should have ~30 daily entries
      expect(body.daily.length).toBeGreaterThanOrEqual(28);
      expect(body.daily.length).toBeLessThanOrEqual(31);
    }
  });
});

test.describe('A2A Inbox API', () => {
  test('GET /api/a2a/inbox returns inbox messages', async ({ request }) => {
    const response = await request.get('/api/a2a/inbox');

    if (response.status() === 200) {
      const body = await response.json();
      expect(body.messages).toBeDefined();
      expect(Array.isArray(body.messages)).toBe(true);
      expect(typeof body.count).toBe('number');
    } else {
      expect(response.status()).toBe(400);
    }
  });

  test('GET /api/a2a/stats returns inbox stats', async ({ request }) => {
    const response = await request.get('/api/a2a/stats');

    if (response.status() === 200) {
      const body = await response.json();
      expect(typeof body.totalMessages).toBe('number');
      expect(typeof body.last24h).toBe('number');
      expect(typeof body.last7d).toBe('number');
      expect(body.byIntent).toBeDefined();
      expect(body.bySender).toBeDefined();
      expect(body.byStatus).toBeDefined();
      expect(typeof body.avgProcessingTimeMs).toBe('number');
    } else {
      expect(response.status()).toBe(400);
    }
  });
});

test.describe('A2A Capabilities', () => {
  test('GET /a2a/capabilities returns supported intents', async ({ request }) => {
    const response = await request.get('/a2a/capabilities');
    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(body.agent_id).toBeDefined();
    expect(body.protocol_version).toBe('1.0');
    expect(body.supported_intents).toBeDefined();
    expect(Array.isArray(body.supported_intents)).toBe(true);
    expect(body.supported_intents.length).toBeGreaterThanOrEqual(3);

    const intentNames = body.supported_intents.map((i: any) => i.intent);
    expect(intentNames).toContain('VERIFY_COMPATIBILITY');
    expect(intentNames).toContain('CHECK_LOYALTY_STATUS');
    expect(intentNames).toContain('REQUEST_HUMAN_HANDOFF');
    expect(body.endpoint).toBe('/a2a/inbox');
  });
});
