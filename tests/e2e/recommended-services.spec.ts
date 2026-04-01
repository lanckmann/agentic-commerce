import { test, expect } from '@playwright/test';

/**
 * E2E Tests — Recommended Services (Health, Rate Limit, Webhook Queue, Scheduler, Audit, Export)
 *
 * Prerequisites:
 *   - Server running: npm run dev
 *   - Redis running locally or REDIS_URL set
 */

test.describe('Health Check API', () => {
  test('GET /api/health returns system health', async ({ request }) => {
    const response = await request.get('/api/health');
    expect([200, 503]).toContain(response.status());

    const body = await response.json();
    expect(body.status).toBeDefined();
    expect(body.version).toBeDefined();
    expect(typeof body.uptime).toBe('number');
    expect(Array.isArray(body.components)).toBe(true);
    expect(body.memory).toBeDefined();
  });

  test('GET /api/health/live returns liveness', async ({ request }) => {
    const response = await request.get('/api/health/live');
    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(body.status).toBe('ok');
    expect(typeof body.uptime).toBe('number');
  });

  test('GET /api/health/ready returns readiness', async ({ request }) => {
    const response = await request.get('/api/health/ready');
    expect([200, 503]).toContain(response.status());

    const body = await response.json();
    expect(typeof body.ready).toBe('boolean');
    expect(body.checks).toBeDefined();
  });
});

test.describe('Rate Limit API', () => {
  test('GET /api/rate-limit/stats returns stats', async ({ request }) => {
    const response = await request.get('/api/rate-limit/stats');
    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(typeof body.totalChecks).toBe('number');
    expect(typeof body.totalBlocked).toBe('number');
    expect(typeof body.blockRate).toBe('number');
  });
});

test.describe('Webhook Queue API', () => {
  test('GET /api/webhooks/queue/stats returns queue stats', async ({ request }) => {
    const response = await request.get('/api/webhooks/queue/stats');
    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(typeof body.pending).toBe('number');
    expect(typeof body.completed).toBe('number');
  });

  test('GET /api/webhooks/dlq returns dead-letter queue', async ({ request }) => {
    const response = await request.get('/api/webhooks/dlq');
    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(Array.isArray(body.jobs)).toBe(true);
    expect(typeof body.count).toBe('number');
  });
});

test.describe('Scheduler API', () => {
  test('GET /api/scheduler/tasks returns task list', async ({ request }) => {
    const response = await request.get('/api/scheduler/tasks');
    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(Array.isArray(body.tasks)).toBe(true);
    expect(typeof body.count).toBe('number');
  });

  test('GET /api/scheduler/stats returns scheduler stats', async ({ request }) => {
    const response = await request.get('/api/scheduler/stats');
    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(typeof body.totalTasks).toBe('number');
    expect(typeof body.enabledTasks).toBe('number');
  });
});

test.describe('Audit Log API', () => {
  test('GET /api/audit-logs returns logs', async ({ request }) => {
    const response = await request.get('/api/audit-logs');
    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(Array.isArray(body.logs)).toBe(true);
    expect(typeof body.count).toBe('number');
  });

  test('GET /api/audit-logs/stats returns stats', async ({ request }) => {
    const response = await request.get('/api/audit-logs/stats');
    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(typeof body.totalEntries).toBe('number');
    expect(body.bySeverity).toBeDefined();
  });
});

test.describe('Export API', () => {
  test('GET /api/exports returns exports list', async ({ request }) => {
    const response = await request.get('/api/exports?shop=test-store.myshopify.com');
    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(Array.isArray(body.exports)).toBe(true);
    expect(typeof body.count).toBe('number');
  });

  test('GET /api/exports requires shop parameter', async ({ request }) => {
    const response = await request.get('/api/exports');
    expect(response.status()).toBe(400);
  });

  test('POST /api/exports creates an export request', async ({ request }) => {
    const response = await request.post('/api/exports?shop=test-store.myshopify.com', {
      data: {
        type: 'analytics_funnel',
        format: 'json',
      },
    });
    expect(response.status()).toBe(201);

    const body = await response.json();
    expect(body.id).toBeDefined();
    expect(body.status).toBe('pending');
    expect(body.type).toBe('analytics_funnel');
  });
});
