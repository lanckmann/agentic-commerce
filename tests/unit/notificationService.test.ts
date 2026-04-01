// @ts-nocheck
/**
 * Tests unitaires pour le service de notifications in-app
 * @vitest-environment node
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

// Mock Redis
let mockStore: Record<string, unknown> = {};

vi.mock('../../src/cache/redisClient.js', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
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
  pushNotification,
  getNotifications,
  markAsRead,
  markAllAsRead,
  getUnreadCount,
  notifyAgentProductView,
  notifyAgentCheckout,
  notifyPlanChanged,
  notifyOnboardingComplete,
} = await import('../../src/services/notificationService.js');

const SHOP = 'test-store.myshopify.com';

describe('NotificationService', () => {
  beforeEach(() => {
    mockStore = {};
  });

  describe('pushNotification', () => {
    it('should create a notification with correct fields', async () => {
      const notif = await pushNotification(SHOP, 'system', 'Test Title', 'Test message');

      expect(notif.id).toMatch(/^notif_/);
      expect(notif.type).toBe('system');
      expect(notif.title).toBe('Test Title');
      expect(notif.message).toBe('Test message');
      expect(notif.read).toBe(false);
      expect(notif.createdAt).toBeDefined();
    });

    it('should include metadata when provided', async () => {
      const notif = await pushNotification(
        SHOP, 'agent_product_view', 'View', 'Agent viewed product',
        { productId: '123', agentId: 'chatgpt' }
      );

      expect(notif.metadata).toEqual({ productId: '123', agentId: 'chatgpt' });
    });

    it('should cap notifications at 50 per merchant', async () => {
      // Push 55 notifications
      for (let i = 0; i < 55; i++) {
        await pushNotification(SHOP, 'system', `Title ${i}`, `Message ${i}`);
      }

      const all = await getNotifications(SHOP);
      expect(all.length).toBeLessThanOrEqual(50);
    });
  });

  describe('getNotifications', () => {
    it('should return empty array for new merchant', async () => {
      const notifs = await getNotifications('unknown-shop.myshopify.com');
      expect(notifs).toEqual([]);
    });

    it('should return notifications newest first', async () => {
      await pushNotification(SHOP, 'system', 'First', 'First');
      await pushNotification(SHOP, 'system', 'Second', 'Second');

      const notifs = await getNotifications(SHOP);
      expect(notifs[0].title).toBe('Second');
      expect(notifs[1].title).toBe('First');
    });

    it('should filter unread only', async () => {
      await pushNotification(SHOP, 'system', 'One', 'One');
      const notif2 = await pushNotification(SHOP, 'system', 'Two', 'Two');

      await markAsRead(SHOP, [notif2.id]);

      const unread = await getNotifications(SHOP, { unreadOnly: true });
      expect(unread.length).toBe(1);
      expect(unread[0].title).toBe('One');
    });

    it('should respect limit parameter', async () => {
      for (let i = 0; i < 10; i++) {
        await pushNotification(SHOP, 'system', `N${i}`, `N${i}`);
      }

      const limited = await getNotifications(SHOP, { limit: 3 });
      expect(limited.length).toBe(3);
    });
  });

  describe('markAsRead / markAllAsRead', () => {
    it('should mark specific notifications as read', async () => {
      const n1 = await pushNotification(SHOP, 'system', 'A', 'A');
      await pushNotification(SHOP, 'system', 'B', 'B');

      const marked = await markAsRead(SHOP, [n1.id]);
      expect(marked).toBe(1);

      const unread = await getUnreadCount(SHOP);
      expect(unread).toBe(1);
    });

    it('should mark all as read', async () => {
      await pushNotification(SHOP, 'system', 'A', 'A');
      await pushNotification(SHOP, 'system', 'B', 'B');
      await pushNotification(SHOP, 'system', 'C', 'C');

      const marked = await markAllAsRead(SHOP);
      expect(marked).toBe(3);

      const unread = await getUnreadCount(SHOP);
      expect(unread).toBe(0);
    });
  });

  describe('getUnreadCount', () => {
    it('should return 0 for new merchant', async () => {
      const count = await getUnreadCount('fresh-shop.myshopify.com');
      expect(count).toBe(0);
    });

    it('should count only unread notifications', async () => {
      const n1 = await pushNotification(SHOP, 'system', 'A', 'A');
      await pushNotification(SHOP, 'system', 'B', 'B');

      expect(await getUnreadCount(SHOP)).toBe(2);

      await markAsRead(SHOP, [n1.id]);
      expect(await getUnreadCount(SHOP)).toBe(1);
    });
  });

  describe('Convenience methods', () => {
    it('notifyAgentProductView should create agent_product_view notification', async () => {
      await notifyAgentProductView(SHOP, 'chatgpt-shopping-agent', 'Nike Air Max', 'prod_123');

      const notifs = await getNotifications(SHOP);
      expect(notifs.length).toBe(1);
      expect(notifs[0].type).toBe('agent_product_view');
      expect(notifs[0].message).toContain('ChatGPT Shopping');
      expect(notifs[0].message).toContain('Nike Air Max');
    });

    it('notifyAgentCheckout should create agent_checkout notification', async () => {
      await notifyAgentCheckout(SHOP, 'claude-shopping-agent', 3, '150.00 USD');

      const notifs = await getNotifications(SHOP);
      expect(notifs.length).toBe(1);
      expect(notifs[0].type).toBe('agent_checkout');
      expect(notifs[0].message).toContain('Claude Shopping');
      expect(notifs[0].message).toContain('3 articles');
    });

    it('notifyPlanChanged should create plan_changed notification', async () => {
      await notifyPlanChanged(SHOP, 'free', 'growth');

      const notifs = await getNotifications(SHOP);
      expect(notifs.length).toBe(1);
      expect(notifs[0].type).toBe('plan_changed');
      expect(notifs[0].message).toContain('free');
      expect(notifs[0].message).toContain('growth');
    });

    it('notifyOnboardingComplete should create onboarding_complete notification', async () => {
      await notifyOnboardingComplete(SHOP, 15);

      const notifs = await getNotifications(SHOP);
      expect(notifs.length).toBe(1);
      expect(notifs[0].type).toBe('onboarding_complete');
      expect(notifs[0].message).toContain('15 produits');
    });
  });
});
