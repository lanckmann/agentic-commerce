/**
 * Integration Tests: Services with Mock Repositories
 * 
 * These tests verify that services correctly use the repository interfaces.
 * By injecting mock repositories, we can test service logic in isolation.
 */

import { describe, it, expect, beforeEach, vi } from "vitest";

// Mock logger first to prevent env validation issues
vi.mock('../../utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import {
  MockAuditLogRepository,
  MockAnalyticsRepository,
  MockNotificationRepository,
} from "./mockRepositories.js";

// Import services
import {
  writeAuditLog,
  queryAuditLogs,
  getAuditLogEntry,
  setAuditLogRepository,
} from "../../services/auditLogService.js";

import {
  recordFunnelEvent,
  recordMerchantInstall,
  getMerchantLifecycle,
  setAnalyticsRepository,
} from "../../services/analyticsService.js";

import {
  pushNotification,
  getNotifications,
  markAsRead,
  getUnreadCount,
  setNotificationRepository,
} from "../../services/notificationService.js";

// ── Audit Log Service Tests ─────────────────────────────────────────────────

describe("AuditLogService with MockRepository", () => {
  let mockRepo: MockAuditLogRepository;

  beforeEach(() => {
    mockRepo = new MockAuditLogRepository();
    setAuditLogRepository(mockRepo);
  });

  it("writes audit log entry via repository", async () => {
    const entry = await writeAuditLog({
      action: "auth.login",
      severity: "info",
      merchantDomain: "test-store.myshopify.com",
      actor: "user@example.com",
      actorType: "merchant",
      success: true,
    });

    expect(entry.id).toBeDefined();
    expect(entry.timestamp).toBeDefined();
    expect(entry.integrityHash).toBeDefined();

    const stored = await mockRepo.getEntry(entry.id);
    expect(stored).toEqual(entry);
  });

  it("adds entries to global and merchant lists", async () => {
    const entry = await writeAuditLog({
      action: "config.update",
      severity: "info",
      merchantDomain: "shop1.myshopify.com",
      actor: "system",
      actorType: "system",
      success: true,
    });

    const globalList = await mockRepo.getGlobalIdList();
    expect(globalList).toContain(entry.id);

    const merchantList = await mockRepo.getMerchantIdList("shop1.myshopify.com");
    expect(merchantList).toContain(entry.id);
  });

  it("increments stats counters", async () => {
    await writeAuditLog({
      action: "auth.failed",
      severity: "warning",
      merchantDomain: "test.myshopify.com",
      actor: "attacker",
      actorType: "agent",
      success: false,
    });

    expect(await mockRepo.getStatValue("total")).toBe(1);
    expect(await mockRepo.getStatValue("severity:warning")).toBe(1);
    expect(await mockRepo.getStatValue("action:auth.failed")).toBe(1);
    expect(await mockRepo.getStatValue("failures")).toBe(1);
  });

  it("queries entries by merchant domain", async () => {
    await writeAuditLog({
      action: "auth.login",
      severity: "info",
      merchantDomain: "shop-a.myshopify.com",
      actor: "user1",
      actorType: "merchant",
      success: true,
    });

    await writeAuditLog({
      action: "auth.login",
      severity: "info",
      merchantDomain: "shop-b.myshopify.com",
      actor: "user2",
      actorType: "merchant",
      success: true,
    });

    const resultsA = await queryAuditLogs({ merchantDomain: "shop-a.myshopify.com" });
    expect(resultsA.length).toBe(1);
    expect(resultsA[0].merchantDomain).toBe("shop-a.myshopify.com");
  });

  it("retrieves single entry by ID", async () => {
    const entry = await writeAuditLog({
      action: "apikey.create",
      severity: "info",
      merchantDomain: "test.myshopify.com",
      actor: "admin",
      actorType: "merchant",
      success: true,
    });

    const retrieved = await getAuditLogEntry(entry.id);
    expect(retrieved).toEqual(entry);
  });
});

// ── Analytics Service Tests ─────────────────────────────────────────────────

describe("AnalyticsService with MockRepository", () => {
  let mockRepo: MockAnalyticsRepository;

  beforeEach(() => {
    mockRepo = new MockAnalyticsRepository();
    setAnalyticsRepository(mockRepo);
  });

  it("records funnel events", async () => {
    const today = new Date().toISOString().slice(0, 10);

    await recordFunnelEvent({
      stage: "ai_view",
      merchantDomain: "test.myshopify.com",
      agentId: "chatgpt",
      productId: "product-123",
      timestamp: new Date().toISOString(),
    });

    const stats = await mockRepo.getDailyStats("test.myshopify.com", today);
    expect(stats).toBeDefined();
    expect(stats!.ai_views).toBe(1);
  });

  it("accumulates daily stats", async () => {
    const today = new Date().toISOString().slice(0, 10);

    await recordFunnelEvent({
      stage: "ai_view",
      merchantDomain: "test.myshopify.com",
      agentId: "agent1",
      timestamp: new Date().toISOString(),
    });

    await recordFunnelEvent({
      stage: "ai_cart",
      merchantDomain: "test.myshopify.com",
      agentId: "agent1",
      timestamp: new Date().toISOString(),
    });

    await recordFunnelEvent({
      stage: "ai_order",
      merchantDomain: "test.myshopify.com",
      agentId: "agent1",
      revenue: 99.99,
      currency: "USD",
      timestamp: new Date().toISOString(),
    });

    const stats = await mockRepo.getDailyStats("test.myshopify.com", today);
    expect(stats!.ai_views).toBe(1);
    expect(stats!.ai_carts).toBe(1);
    expect(stats!.ai_orders).toBe(1);
    expect(stats!.revenue).toBe(99.99);
  });

  it("tracks agent stats", async () => {
    const today = new Date().toISOString().slice(0, 10);

    await recordFunnelEvent({
      stage: "ai_view",
      merchantDomain: "test.myshopify.com",
      agentId: "claude-agent",
      timestamp: new Date().toISOString(),
    });

    const agentStats = await mockRepo.getAgentStats("test.myshopify.com", "claude-agent", today);
    expect(agentStats).toBeDefined();
    expect(agentStats!.views).toBe(1);
  });

  it("records merchant lifecycle", async () => {
    await recordMerchantInstall("new-shop.myshopify.com");

    const lifecycle = await getMerchantLifecycle("new-shop.myshopify.com");
    expect(lifecycle).toBeDefined();
    expect(lifecycle!.merchant_domain).toBe("new-shop.myshopify.com");
    expect(lifecycle!.first_ai_order_at).toBeNull();

    const index = await mockRepo.getLifecycleIndex();
    expect(index).toContain("new-shop.myshopify.com");
  });

  it("skips duplicate merchant install", async () => {
    await recordMerchantInstall("shop.myshopify.com");
    const first = await getMerchantLifecycle("shop.myshopify.com");

    await recordMerchantInstall("shop.myshopify.com");
    const second = await getMerchantLifecycle("shop.myshopify.com");

    expect(first!.merchant_installed_at).toBe(second!.merchant_installed_at);
  });
});

// ── Notification Service Tests ──────────────────────────────────────────────

describe("NotificationService with MockRepository", () => {
  let mockRepo: MockNotificationRepository;

  beforeEach(() => {
    mockRepo = new MockNotificationRepository();
    setNotificationRepository(mockRepo);
  });

  it("pushes notifications", async () => {
    const notif = await pushNotification(
      "test.myshopify.com",
      "agent_product_view",
      "Agent viewed product",
      "ChatGPT viewed Blue Widget",
      { productId: "123" }
    );

    expect(notif.id).toBeDefined();
    expect(notif.type).toBe("agent_product_view");
    expect(notif.read).toBe(false);

    const list = await mockRepo.getNotificationList("test.myshopify.com");
    expect(list!.notifications.length).toBe(1);
  });

  it("retrieves notifications", async () => {
    await pushNotification("shop.myshopify.com", "system", "Test 1", "Message 1");
    await pushNotification("shop.myshopify.com", "system", "Test 2", "Message 2");

    const notifications = await getNotifications("shop.myshopify.com");
    expect(notifications.length).toBe(2);
  });

  it("filters unread notifications", async () => {
    await pushNotification("shop.myshopify.com", "system", "Unread", "Unread message");
    const notif = await pushNotification("shop.myshopify.com", "system", "Read", "Read message");

    await markAsRead("shop.myshopify.com", [notif.id]);

    const unread = await getNotifications("shop.myshopify.com", { unreadOnly: true });
    expect(unread.length).toBe(1);
    expect(unread[0].title).toBe("Unread");
  });

  it("marks notifications as read", async () => {
    const notif1 = await pushNotification("shop.myshopify.com", "system", "N1", "M1");
    const notif2 = await pushNotification("shop.myshopify.com", "system", "N2", "M2");

    const markedCount = await markAsRead("shop.myshopify.com", [notif1.id, notif2.id]);
    expect(markedCount).toBe(2);

    const unreadCount = await getUnreadCount("shop.myshopify.com");
    expect(unreadCount).toBe(0);
  });

  it("returns unread count", async () => {
    await pushNotification("shop.myshopify.com", "system", "N1", "M1");
    await pushNotification("shop.myshopify.com", "system", "N2", "M2");
    await pushNotification("shop.myshopify.com", "system", "N3", "M3");

    const count = await getUnreadCount("shop.myshopify.com");
    expect(count).toBe(3);
  });

  it("limits notification list size", async () => {
    // Push 55 notifications (max is 50)
    for (let i = 0; i < 55; i++) {
      await pushNotification("shop.myshopify.com", "system", `N${i}`, `M${i}`);
    }

    const notifications = await getNotifications("shop.myshopify.com");
    expect(notifications.length).toBe(50);
  });
});
