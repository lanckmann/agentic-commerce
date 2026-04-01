// @ts-nocheck
/**
 * Unit tests for A2A Inbox Service
 * @vitest-environment node
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

// Mock Redis
let mockStore: Record<string, unknown> = {};

vi.mock('../../src/cache/redisClient.js', () => ({
  RedisStore: vi.fn().mockImplementation(function(this: any) {
    this.get = vi.fn().mockImplementation(
      async (key: string) => mockStore[key] || null
    ) as any;
    this.set = vi.fn().mockImplementation(
      async (key: string, value: unknown) => { mockStore[key] = value; }
    ) as any;
    this.delete = vi.fn().mockImplementation(
      async (key: string) => { delete mockStore[key]; }
    ) as any;
  }),
  getRedisClient: vi.fn(),
}));

const {
  logA2AMessage,
  getA2AInbox,
  getA2AInboxStats,
} = await import('../../src/services/a2aInboxService.js');

const SHOP = 'test-store.myshopify.com';

function makeEntry(overrides = {}) {
  return {
    messageId: `msg_${Date.now()}_${Math.random()}`,
    responseId: `resp_${Date.now()}`,
    senderAgentId: 'chatgpt-agent',
    intent: 'VERIFY_COMPATIBILITY',
    status: 'success' as const,
    payload: { product_id: 'prod-1' },
    result: { compatible: true },
    merchantDomain: SHOP,
    timestamp: new Date().toISOString(),
    processingTimeMs: 45,
    ...overrides,
  };
}

describe('A2A Inbox Service', () => {
  beforeEach(() => {
    mockStore = {};
  });

  describe('logA2AMessage', () => {
    it('should log a new message to empty inbox', async () => {
      const entry = makeEntry();
      await logA2AMessage(entry);

      const stored = mockStore[SHOP] as any;
      expect(stored).toBeDefined();
      expect(stored.entries.length).toBe(1);
      expect(stored.entries[0].messageId).toBe(entry.messageId);
    });

    it('should prepend newest messages first', async () => {
      const entry1 = makeEntry({ messageId: 'msg_1', timestamp: '2025-01-01T10:00:00Z' });
      const entry2 = makeEntry({ messageId: 'msg_2', timestamp: '2025-01-01T11:00:00Z' });

      await logA2AMessage(entry1);
      await logA2AMessage(entry2);

      const stored = mockStore[SHOP] as any;
      expect(stored.entries.length).toBe(2);
      expect(stored.entries[0].messageId).toBe('msg_2');
      expect(stored.entries[1].messageId).toBe('msg_1');
    });

    it('should cap at 200 entries', async () => {
      // Seed 200 entries
      mockStore[SHOP] = {
        entries: Array.from({ length: 200 }, (_, i) => makeEntry({ messageId: `old_${i}` })),
        updatedAt: new Date().toISOString(),
      };

      await logA2AMessage(makeEntry({ messageId: 'new_one' }));

      const stored = mockStore[SHOP] as any;
      expect(stored.entries.length).toBe(200);
      expect(stored.entries[0].messageId).toBe('new_one');
    });
  });

  describe('getA2AInbox', () => {
    it('should return empty array when no messages', async () => {
      const result = await getA2AInbox(SHOP);
      expect(result).toEqual([]);
    });

    it('should return all messages for a merchant', async () => {
      await logA2AMessage(makeEntry({ messageId: 'msg_a' }));
      await logA2AMessage(makeEntry({ messageId: 'msg_b' }));

      const result = await getA2AInbox(SHOP);
      expect(result.length).toBe(2);
    });

    it('should filter by intent', async () => {
      await logA2AMessage(makeEntry({ intent: 'VERIFY_COMPATIBILITY' }));
      await logA2AMessage(makeEntry({ intent: 'CHECK_LOYALTY_STATUS' }));

      const result = await getA2AInbox(SHOP, { intent: 'CHECK_LOYALTY_STATUS' });
      expect(result.length).toBe(1);
      expect(result[0].intent).toBe('CHECK_LOYALTY_STATUS');
    });

    it('should filter by sender agent', async () => {
      await logA2AMessage(makeEntry({ senderAgentId: 'chatgpt' }));
      await logA2AMessage(makeEntry({ senderAgentId: 'claude' }));

      const result = await getA2AInbox(SHOP, { senderAgentId: 'claude' });
      expect(result.length).toBe(1);
      expect(result[0].senderAgentId).toBe('claude');
    });

    it('should respect limit parameter', async () => {
      await logA2AMessage(makeEntry({ messageId: 'a' }));
      await logA2AMessage(makeEntry({ messageId: 'b' }));
      await logA2AMessage(makeEntry({ messageId: 'c' }));

      const result = await getA2AInbox(SHOP, { limit: 2 });
      expect(result.length).toBe(2);
    });
  });

  describe('getA2AInboxStats', () => {
    it('should return empty stats when no messages', async () => {
      const stats = await getA2AInboxStats(SHOP);
      expect(stats.totalMessages).toBe(0);
      expect(stats.avgProcessingTimeMs).toBe(0);
    });

    it('should compute correct stats', async () => {
      await logA2AMessage(makeEntry({
        intent: 'VERIFY_COMPATIBILITY',
        senderAgentId: 'chatgpt',
        status: 'success',
        processingTimeMs: 50,
      }));
      await logA2AMessage(makeEntry({
        intent: 'CHECK_LOYALTY_STATUS',
        senderAgentId: 'claude',
        status: 'success',
        processingTimeMs: 30,
      }));
      await logA2AMessage(makeEntry({
        intent: 'VERIFY_COMPATIBILITY',
        senderAgentId: 'chatgpt',
        status: 'error',
        processingTimeMs: 10,
      }));

      const stats = await getA2AInboxStats(SHOP);
      expect(stats.totalMessages).toBe(3);
      expect(stats.byIntent['VERIFY_COMPATIBILITY']).toBe(2);
      expect(stats.byIntent['CHECK_LOYALTY_STATUS']).toBe(1);
      expect(stats.bySender['chatgpt']).toBe(2);
      expect(stats.bySender['claude']).toBe(1);
      expect(stats.byStatus['success']).toBe(2);
      expect(stats.byStatus['error']).toBe(1);
      expect(stats.avgProcessingTimeMs).toBe(30); // (50+30+10)/3
    });
  });
});
