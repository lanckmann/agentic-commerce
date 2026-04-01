/**
 * In-App Notification Service
 * ───────────────────────────
 * Provides real-time notifications to merchants when AI agents interact
 * with their products. Notifications are stored via the repository pattern
 * and served via a polling API endpoint (with SSE upgrade path).
 *
 * Architecture: Uses repository pattern for data access abstraction.
 * The service depends on INotificationRepository interface, allowing
 * future migration to PostgreSQL without modifying this code.
 *
 * Notification types:
 *  - agent_product_view:  An AI agent searched/viewed a product
 *  - agent_checkout:      An AI agent initiated a checkout
 *  - plan_changed:        Billing plan was updated
 *  - onboarding_complete: Merchant finished onboarding wizard
 */

import { logger } from "../utils/logger.js";
import { getNotificationRepository } from "../repositories/index.js";
import type { INotificationRepository } from "../repositories/interfaces/INotificationRepository.js";

// Re-export types from repository interface for backward compatibility
export type {
  NotificationType,
  Notification,
  NotificationList,
} from "../repositories/interfaces/INotificationRepository.js";

import type {
  NotificationType,
  Notification,
  NotificationList,
} from "../repositories/interfaces/INotificationRepository.js";

// ─── Repository Access ───────────────────────────────────────────────────────

let _repository: INotificationRepository | null = null;

function getRepository(): INotificationRepository {
  if (!_repository) {
    _repository = getNotificationRepository();
  }
  return _repository;
}

/**
 * Inject a custom repository (useful for testing)
 */
export function setNotificationRepository(repo: INotificationRepository): void {
  _repository = repo;
}

const MAX_NOTIFICATIONS_PER_MERCHANT = 50;

// ─── Core API ────────────────────────────────────────────────────────────────

function generateId(): string {
  return `notif_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Push a new notification to a merchant's notification list.
 */
export async function pushNotification(
  shopDomain: string,
  type: NotificationType,
  title: string,
  message: string,
  metadata?: Record<string, unknown>
): Promise<Notification> {
  const repo = getRepository();
  const notification: Notification = {
    id: generateId(),
    type,
    title,
    message,
    metadata,
    read: false,
    createdAt: new Date().toISOString(),
  };

  try {
    const existing = await repo.getNotificationList(shopDomain);
    const list: NotificationList = existing || {
      notifications: [],
      updatedAt: new Date().toISOString(),
    };

    // Prepend (newest first) and cap
    list.notifications.unshift(notification);
    if (list.notifications.length > MAX_NOTIFICATIONS_PER_MERCHANT) {
      list.notifications = list.notifications.slice(0, MAX_NOTIFICATIONS_PER_MERCHANT);
    }
    list.updatedAt = new Date().toISOString();

    await repo.saveNotificationList(shopDomain, list);

    logger.info(
      { shop: shopDomain, type, notificationId: notification.id },
      "[Notifications] Pushed notification"
    );
  } catch (error) {
    logger.error(
      { error, shop: shopDomain, type },
      "[Notifications] Failed to push notification"
    );
  }

  return notification;
}

/**
 * Get all notifications for a merchant.
 */
export async function getNotifications(
  shopDomain: string,
  options?: { unreadOnly?: boolean; limit?: number }
): Promise<Notification[]> {
  const repo = getRepository();
  try {
    const list = await repo.getNotificationList(shopDomain);
    if (!list) return [];

    let notifications = list.notifications;

    if (options?.unreadOnly) {
      notifications = notifications.filter((n) => !n.read);
    }

    if (options?.limit) {
      notifications = notifications.slice(0, options.limit);
    }

    return notifications;
  } catch (error) {
    logger.error({ error, shop: shopDomain }, "[Notifications] Failed to get notifications");
    return [];
  }
}

/**
 * Mark one or more notifications as read.
 */
export async function markAsRead(
  shopDomain: string,
  notificationIds: string[]
): Promise<number> {
  const repo = getRepository();
  try {
    const list = await repo.getNotificationList(shopDomain);
    if (!list) return 0;

    let marked = 0;
    const idSet = new Set(notificationIds);

    for (const notif of list.notifications) {
      if (idSet.has(notif.id) && !notif.read) {
        notif.read = true;
        marked++;
      }
    }

    list.updatedAt = new Date().toISOString();
    await repo.saveNotificationList(shopDomain, list);

    return marked;
  } catch (error) {
    logger.error({ error, shop: shopDomain }, "[Notifications] Failed to mark as read");
    return 0;
  }
}

/**
 * Mark all notifications as read.
 */
export async function markAllAsRead(shopDomain: string): Promise<number> {
  const repo = getRepository();
  try {
    const list = await repo.getNotificationList(shopDomain);
    if (!list) return 0;

    let marked = 0;
    for (const notif of list.notifications) {
      if (!notif.read) {
        notif.read = true;
        marked++;
      }
    }

    list.updatedAt = new Date().toISOString();
    await repo.saveNotificationList(shopDomain, list);
    return marked;
  } catch (error) {
    logger.error({ error, shop: shopDomain }, "[Notifications] Failed to mark all as read");
    return 0;
  }
}

/**
 * Get unread notification count.
 */
export async function getUnreadCount(shopDomain: string): Promise<number> {
  const repo = getRepository();
  try {
    const list = await repo.getNotificationList(shopDomain);
    if (!list) return 0;
    return list.notifications.filter((n) => !n.read).length;
  } catch {
    return 0;
  }
}

// ─── Convenience Methods ─────────────────────────────────────────────────────

/**
 * Notify merchant when an AI agent views/searches their products.
 */
export async function notifyAgentProductView(
  shopDomain: string,
  agentId: string,
  productTitle: string,
  productId?: string
): Promise<void> {
  const agentName = formatAgentName(agentId);
  await pushNotification(
    shopDomain,
    "agent_product_view",
    "Agent IA : consultation produit",
    `${agentName} a consulté « ${productTitle} »`,
    { agentId, productTitle, productId }
  );
}

/**
 * Notify merchant when an AI agent creates a checkout.
 */
export async function notifyAgentCheckout(
  shopDomain: string,
  agentId: string,
  itemCount: number,
  totalAmount?: string
): Promise<void> {
  const agentName = formatAgentName(agentId);
  const amountStr = totalAmount ? ` (${totalAmount})` : "";
  await pushNotification(
    shopDomain,
    "agent_checkout",
    "Agent IA : panier créé",
    `${agentName} a créé un panier avec ${itemCount} article${itemCount > 1 ? "s" : ""}${amountStr}`,
    { agentId, itemCount, totalAmount }
  );
}

/**
 * Notify merchant of a plan change.
 */
export async function notifyPlanChanged(
  shopDomain: string,
  oldPlan: string,
  newPlan: string
): Promise<void> {
  await pushNotification(
    shopDomain,
    "plan_changed",
    "Plan mis à jour",
    `Votre plan est passé de ${oldPlan} à ${newPlan}`,
    { oldPlan, newPlan }
  );
}

/**
 * Notify merchant that onboarding is complete.
 */
export async function notifyOnboardingComplete(
  shopDomain: string,
  productsEnriched: number
): Promise<void> {
  await pushNotification(
    shopDomain,
    "onboarding_complete",
    "Configuration terminée",
    `Votre boutique est prête ! ${productsEnriched} produits ont été enrichis pour les agents IA.`,
    { productsEnriched }
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatAgentName(agentId: string): string {
  const knownAgents: Record<string, string> = {
    "chatgpt-shopping-agent": "ChatGPT Shopping",
    "claude-shopping-agent": "Claude Shopping",
    "gemini-shopping-agent": "Gemini Shopping",
    "perplexity-shopping-agent": "Perplexity Shopping",
  };
  return knownAgents[agentId] || agentId || "Un agent IA";
}
