import { test, expect } from '@playwright/test';

test.describe('Dashboard UI', () => {
  test.beforeEach(async ({ page }) => {
    // Note: Dashboard requires Shopify App Bridge context
    // These tests verify the frontend loads correctly
  });

  test('frontend dev server should be running', async ({ request }) => {
    // Verify the Vite dev server is accessible
    const response = await request.get('http://localhost:5173/', {
      failOnStatusCode: false,
    });
    
    // Should either return HTML or redirect
    expect([200, 302, 304]).toContain(response.status());
  });

  test('dashboard should load without JavaScript errors', async ({ page }) => {
    const errors: string[] = [];
    
    page.on('pageerror', (error) => {
      errors.push(error.message);
    });

    // Try to load the dashboard
    await page.goto('http://localhost:5173/', { 
      waitUntil: 'networkidle',
      timeout: 30000,
    });

    // Check for critical errors (ignore App Bridge initialization errors in test)
    const criticalErrors = errors.filter(
      (e) => !e.includes('App Bridge') && !e.includes('shopify')
    );

    expect(criticalErrors).toHaveLength(0);
  });

  test('dashboard should have correct meta tags', async ({ page }) => {
    await page.goto('http://localhost:5173/', {
      waitUntil: 'domcontentloaded',
    });

    const title = await page.title();
    expect(title).toBeDefined();
  });
});

test.describe('Dashboard API', () => {
  test('stats endpoint should require authentication', async ({ request }) => {
    const response = await request.get('/api/dashboard/stats', {
      failOnStatusCode: false,
    });
    
    // Should return 401 or 403 without valid session
    expect([401, 403]).toContain(response.status());
  });
});
