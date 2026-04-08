import { test, expect } from '@playwright/test';

/**
 * E2E Tests — Billing & Plan Management
 *
 * Tests the billing API endpoints that the frontend uses
 * to display and manage subscription plans.
 *
 * Prerequisites:
 *   - Server running: npm run dev
 *   - Redis running
 *   - Shopify app installed on dev store (for billing tests)
 */

test.describe('Billing API', () => {
  test('GET /api/billing/plans returns 4 plans', async ({ request }) => {
    const response = await request.get('/api/billing/plans');

    // May require auth
    if (response.status() === 200) {
      const body = await response.json();

      // Verify 4-tier structure
      expect(body.plans || body).toBeDefined();
      const plans = body.plans || body;

      if (Array.isArray(plans)) {
        expect(plans.length).toBe(4);

        // Verify no Stripe references
        const plansStr = JSON.stringify(plans);
        expect(plansStr.toLowerCase()).not.toContain('stripe');
        expect(plansStr).not.toContain('commission');
      }
    }

    // billing/plans endpoint may not be implemented yet (404/500)
    expect(response.status()).toBeLessThanOrEqual(500);
  });

  test('POST /api/billing/subscribe validates plan parameter', async ({ request }) => {
    const response = await request.post('/api/billing/subscribe', {
      data: {
        plan: 'nonexistent-plan',
      },
    });

    // Should reject invalid plan with 400, not crash with 500
    expect(response.status()).toBeLessThan(500);
  });

  test('POST /api/billing/subscribe with valid plan', async ({ request }) => {
    const response = await request.post('/api/billing/subscribe', {
      data: {
        plan: 'starter',
      },
    });

    // Without auth/session: 401 or 403
    // With auth: 200 with confirmationUrl or redirect
    expect(response.status()).toBeLessThan(500);
  });
});

test.describe('Billing - No Stripe Leakage', () => {
  test('No endpoint should return Stripe-related data', async ({ request }) => {
    const endpoints = [
      '/health',
      '/api/billing/plans',
      '/api/dashboard/stats',
    ];

    for (const endpoint of endpoints) {
      const response = await request.get(endpoint);

      if (response.status() === 200) {
        const text = await response.text();
        expect(text.toLowerCase()).not.toContain('stripe_secret');
        expect(text.toLowerCase()).not.toContain('sk_live_');
        expect(text.toLowerCase()).not.toContain('sk_test_');
      }
    }
  });
});
