// @ts-nocheck
/**
 * Unit tests for Webhook Queue Service
 * @vitest-environment node
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

let mockStore: Record<string, unknown> = {};

vi.mock('../../src/cache/redisClient.js', () => ({
  RedisStore: vi.fn().mockImplementation(function(this: any, prefix: string) {
    this.get = vi.fn().mockImplementation(async (key: string) => mockStore[`${prefix}:${key}`] || null) as any;
    this.set = vi.fn().mockImplementation(async (key: string, value: unknown) => { mockStore[`${prefix}:${key}`] = value; }) as any;
    this.delete = vi.fn().mockImplementation(async (key: string) => { delete mockStore[`${prefix}:${key}`]; }) as any;
  }),
  getRedisClient: vi.fn(),
}));

const {
  enqueueWebhook,
  processNextJob,
  processAllPending,
  getDeadLetterQueue,
  retryDeadLetterJob,
  purgeDeadLetterQueue,
  getWebhookQueueStats,
  registerWebhookHandler,
} = await import('../../src/services/webhookQueueService.js');

const SHOP = 'test-store.myshopify.com';

describe('Webhook Queue Service', () => {
  beforeEach(() => {
    mockStore = {};
  });

  describe('enqueueWebhook', () => {
    it('should enqueue a new webhook', async () => {
      const result = await enqueueWebhook('wh-1', 'orders/create', SHOP, { id: 1 });
      expect(result.queued).toBe(true);
      expect(result.jobId).toBe('wh-1');
    });

    it('should deduplicate already-processed webhooks', async () => {
      // Simulate a processed webhook
      mockStore['webhook:processed:wh-1'] = true;

      const result = await enqueueWebhook('wh-1', 'orders/create', SHOP, { id: 1 });
      expect(result.queued).toBe(false);
      expect(result.reason).toBe('duplicate');
    });

    it('should reject already-queued webhooks', async () => {
      await enqueueWebhook('wh-2', 'orders/create', SHOP, { id: 2 });
      const result = await enqueueWebhook('wh-2', 'orders/create', SHOP, { id: 2 });
      expect(result.queued).toBe(false);
      expect(result.reason).toBe('already_queued');
    });
  });

  describe('processNextJob', () => {
    it('should return null for empty queue', async () => {
      const result = await processNextJob();
      expect(result).toBeNull();
    });

    it('should process a job with registered handler', async () => {
      registerWebhookHandler('orders/create', async (job) => {
        // Handler succeeds
      });

      await enqueueWebhook('wh-3', 'orders/create', SHOP, { id: 3 });
      const result = await processNextJob();

      expect(result).toBeDefined();
      expect(result!.status).toBe('completed');
      expect(result!.id).toBe('wh-3');
    });

    it('should mark job as failed when no handler exists', async () => {
      await enqueueWebhook('wh-4', 'unknown/topic', SHOP, { id: 4 });
      const result = await processNextJob();

      expect(result).toBeDefined();
      expect(result!.status).toBe('failed');
      expect(result!.lastError).toContain('No handler registered');
    });

    it('should retry failed jobs', async () => {
      let attempts = 0;
      registerWebhookHandler('products/update', async () => {
        attempts++;
        if (attempts === 1) throw new Error('Transient error');
      });

      await enqueueWebhook('wh-5', 'products/update', SHOP, { id: 5 });
      const first = await processNextJob();
      expect(first!.status).toBe('pending'); // Retried, back in queue
      expect(first!.lastError).toBe('Transient error');

      // Simulate retry delay passing by clearing nextRetryAt
      const jobEntry = mockStore['webhook:job:wh-5'] as any;
      if (jobEntry) jobEntry.nextRetryAt = undefined;

      const second = await processNextJob();
      expect(second).toBeDefined();
      expect(second!.status).toBe('completed');
    });
  });

  describe('processAllPending', () => {
    it('should process multiple jobs', async () => {
      registerWebhookHandler('orders/create', async () => {});

      await enqueueWebhook('wh-10', 'orders/create', SHOP, { id: 10 });
      await enqueueWebhook('wh-11', 'orders/create', SHOP, { id: 11 });

      const result = await processAllPending();
      expect(result.processed).toBe(2);
      expect(result.succeeded).toBe(2);
    });

    it('should respect maxJobs limit', async () => {
      registerWebhookHandler('orders/create', async () => {});

      await enqueueWebhook('wh-20', 'orders/create', SHOP, { id: 20 });
      await enqueueWebhook('wh-21', 'orders/create', SHOP, { id: 21 });
      await enqueueWebhook('wh-22', 'orders/create', SHOP, { id: 22 });

      const result = await processAllPending(2);
      expect(result.processed).toBe(2);
    });
  });

  describe('dead-letter queue', () => {
    it('should return empty DLQ initially', async () => {
      const dlq = await getDeadLetterQueue();
      expect(dlq).toEqual([]);
    });

    it('should purge DLQ', async () => {
      const count = await purgeDeadLetterQueue();
      expect(count).toBe(0);
    });
  });

  describe('getWebhookQueueStats', () => {
    it('should return stats', async () => {
      const stats = await getWebhookQueueStats();
      expect(typeof stats.pending).toBe('number');
      expect(typeof stats.completed).toBe('number');
      expect(typeof stats.dead).toBe('number');
      expect(Array.isArray(stats.recentErrors)).toBe(true);
    });
  });
});
