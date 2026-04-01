/**
 * Notification Service — Real-time notification management
 * ────────────────────────────────────────────────────────
 * Manages in-memory notification queues per merchant domain
 * with support for Server-Sent Events (SSE) subscriptions.
 *
 * SSE is used instead of WebSocket for better compatibility
 * with Shopify embedded apps.
 */

import { EventEmitter } from "events";
import { logger } from "../utils/logger.js";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  metadata?: Record<string, unknown>;
}

export interface NotificationSubscriber {
  shopDomain: string;
  callback: (notification: Notification) => void;
}

// ─── NotificationService ─────────────────────────────────────────────────────

class NotificationService extends EventEmitter {
  private notifications: Map<string, Notification[]> = new Map();
  private subscribers: Map<string, Set<(n: Notification) => void>> = new Map();
  private readonly maxNotificationsPerShop = 100;

  /**
   * Add a new notification for a merchant
   */
  addNotification(shopDomain: string, notification: Notification): void {
    try {
      // Initialize notifications array if needed
      if (!this.notifications.has(shopDomain)) {
        this.notifications.set(shopDomain, []);
      }

      const notifications = this.notifications.get(shopDomain)!;
      notifications.unshift(notification); // Add to front

      // Keep only the most recent notifications
      if (notifications.length > this.maxNotificationsPerShop) {
        notifications.pop();
      }

      // Emit to all subscribers for this shop
      const subscribers = this.subscribers.get(shopDomain);
      if (subscribers) {
        subscribers.forEach((callback) => {
          try {
            callback(notification);
          } catch (err) {
            logger.error(`Error calling notification subscriber: ${err}`);
          }
        });
      }

      // Emit global event
      this.emit("notification:new", { shopDomain, notification });

      logger.info(`Notification added for ${shopDomain}: ${notification.id}`);
    } catch (err) {
      logger.error(`Error adding notification: ${err}`);
    }
  }

  /**
   * Get all notifications for a merchant (paginated)
   */
  getNotifications(
    shopDomain: string,
    limit: number = 20,
    offset: number = 0
  ): Notification[] {
    const notifications = this.notifications.get(shopDomain) || [];
    return notifications.slice(offset, offset + limit);
  }

  /**
   * Get unread count for a merchant
   */
  getUnreadCount(shopDomain: string): number {
    const notifications = this.notifications.get(shopDomain) || [];
    return notifications.filter((n) => !n.read).length;
  }

  /**
   * Mark a single notification as read
   */
  markAsRead(shopDomain: string, notificationId: string): boolean {
    const notifications = this.notifications.get(shopDomain);
    if (!notifications) return false;

    const notification = notifications.find((n) => n.id === notificationId);
    if (notification) {
      notification.read = true;
      this.emit("notification:read", { shopDomain, notificationId });
      return true;
    }
    return false;
  }

  /**
   * Mark all notifications as read for a merchant
   */
  markAllRead(shopDomain: string): void {
    const notifications = this.notifications.get(shopDomain);
    if (!notifications) return;

    notifications.forEach((n) => {
      n.read = true;
    });

    this.emit("notification:all-read", { shopDomain });
    logger.info(`All notifications marked as read for ${shopDomain}`);
  }

  /**
   * Subscribe to real-time notifications via SSE
   * Returns an unsubscribe function
   */
  subscribe(
    shopDomain: string,
    callback: (notification: Notification) => void
  ): () => void {
    if (!this.subscribers.has(shopDomain)) {
      this.subscribers.set(shopDomain, new Set());
    }

    const subscribers = this.subscribers.get(shopDomain)!;
    subscribers.add(callback);

    logger.debug(`Subscriber added for ${shopDomain}. Total: ${subscribers.size}`);

    // Return unsubscribe function
    return () => {
      subscribers.delete(callback);
      logger.debug(
        `Subscriber removed for ${shopDomain}. Total: ${subscribers.size}`
      );
    };
  }

  /**
   * Clear all notifications for a merchant
   */
  clearNotifications(shopDomain: string): void {
    this.notifications.delete(shopDomain);
    this.emit("notification:cleared", { shopDomain });
  }

  /**
   * Get subscriber count for a shop (for monitoring)
   */
  getSubscriberCount(shopDomain: string): number {
    return this.subscribers.get(shopDomain)?.size || 0;
  }

  /**
   * Get total active subscribers across all shops
   */
  getTotalSubscribers(): number {
    let total = 0;
    this.subscribers.forEach((set) => {
      total += set.size;
    });
    return total;
  }
}

// ─── Singleton Export ────────────────────────────────────────────────────────

export const notificationService = new NotificationService();
