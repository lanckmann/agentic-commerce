/**
 * Tests d'intégration pour les API notifications et onboarding
 * @vitest-environment node
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

// Mock logger first to prevent env validation issues
vi.mock('../../src/utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock Redis for the entire test suite
const mockStore: Record<string, unknown> = {};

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
  getRedisClient: vi.fn().mockReturnValue({
    get: vi.fn(),
    set: vi.fn(),
    del: vi.fn(),
    scan: vi.fn().mockResolvedValue(['0', []]),
  }),
}));

// Mock merchantRegistry
vi.mock('../../src/services/merchantRegistry.js', () => ({
  getShopifyClientForMerchant: vi.fn().mockResolvedValue({
    fetchProducts: vi.fn().mockResolvedValue([
      {
        id: 'gid://shopify/Product/123',
        title: 'Test Product',
        description: 'A test product',
        descriptionHtml: '<p>A test product</p>',
        handle: 'test-product',
        productType: 'Shoes',
        vendor: 'Test Vendor',
        tags: ['test'],
        variants: [],
        metafields: [],
      },
    ]),
    getActiveSubscription: vi.fn().mockResolvedValue(null),
  }),
  authorizeMerchantAccess: vi.fn(),
  bindSessionToMerchants: vi.fn(),
  unbindSession: vi.fn(),
  getSessionBinding: vi.fn(),
  seedMerchantFromEnv: vi.fn(),
  isMerchantAuthEnforced: vi.fn().mockReturnValue(false),
  getMerchantRecord: vi.fn(),
}));

// Mock semanticEngine
vi.mock('../../src/semanticEngine.js', () => ({
  createSemanticEngine: vi.fn().mockReturnValue({
    enrichProduct: vi.fn().mockResolvedValue({ enriched: true }),
  }),
}));

// Mock catalogAuditor
vi.mock('../../src/services/catalogAuditor.js', () => ({
  triggerCatalogAuditAsync: vi.fn(),
}));

const {
  pushNotification,
  getNotifications,
  markAsRead,
  markAllAsRead,
  getUnreadCount,
} = await import('../../src/services/notificationService.js');

const SHOP = 'test-store.myshopify.com';

describe('Notification API Integration', () => {
  beforeEach(() => {
    // Clear mock store
    Object.keys(mockStore).forEach((key) => delete mockStore[key]);
  });

  describe('Notification lifecycle', () => {
    it('should handle full notification lifecycle: create → read → mark → verify', async () => {
      // 1. Push notifications
      const n1 = await pushNotification(SHOP, 'agent_product_view', 'View 1', 'Agent viewed Product A');
      const n2 = await pushNotification(SHOP, 'agent_checkout', 'Checkout', 'Agent created cart');
      const n3 = await pushNotification(SHOP, 'plan_changed', 'Plan', 'Upgraded to Growth');

      expect(n1.id).toBeTruthy();
      expect(n2.id).toBeTruthy();
      expect(n3.id).toBeTruthy();

      // 2. Read all notifications
      const allNotifs = await getNotifications(SHOP);
      expect(allNotifs).toHaveLength(3);
      // Should be newest first
      expect(allNotifs[0].id).toBe(n3.id);

      // 3. Check unread count
      let unread = await getUnreadCount(SHOP);
      expect(unread).toBe(3);

      // 4. Mark one as read
      const marked = await markAsRead(SHOP, [n1.id]);
      expect(marked).toBe(1);

      // 5. Verify unread count decreased
      unread = await getUnreadCount(SHOP);
      expect(unread).toBe(2);

      // 6. Get unread only
      const unreadNotifs = await getNotifications(SHOP, { unreadOnly: true });
      expect(unreadNotifs).toHaveLength(2);

      // 7. Mark all as read
      const allMarked = await markAllAsRead(SHOP);
      expect(allMarked).toBe(2);

      // 8. Verify all read
      unread = await getUnreadCount(SHOP);
      expect(unread).toBe(0);
    });
  });

  describe('Multi-merchant isolation', () => {
    it('should keep notifications separate per merchant', async () => {
      const shop1 = 'shop1.myshopify.com';
      const shop2 = 'shop2.myshopify.com';

      await pushNotification(shop1, 'system', 'Shop1 Notif', 'For shop 1');
      await pushNotification(shop2, 'system', 'Shop2 Notif A', 'For shop 2');
      await pushNotification(shop2, 'system', 'Shop2 Notif B', 'For shop 2');

      const shop1Notifs = await getNotifications(shop1);
      const shop2Notifs = await getNotifications(shop2);

      expect(shop1Notifs).toHaveLength(1);
      expect(shop2Notifs).toHaveLength(2);

      expect(shop1Notifs[0].message).toBe('For shop 1');
    });
  });

  describe('Notification types', () => {
    it('should support all notification types', async () => {
      const types = [
        'agent_product_view',
        'agent_checkout',
        'plan_changed',
        'onboarding_complete',
        'enrichment_complete',
        'system',
      ] as const;

      for (const type of types) {
        await pushNotification(SHOP, type, `${type} title`, `${type} message`);
      }

      const notifs = await getNotifications(SHOP);
      expect(notifs).toHaveLength(types.length);

      const foundTypes = notifs.map((n) => n.type);
      for (const type of types) {
        expect(foundTypes).toContain(type);
      }
    });
  });
});
