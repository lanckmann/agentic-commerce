/**
 * Notification Repository Interface
 * 
 * Abstracts in-app notification storage.
 * Implementations can target Redis, PostgreSQL, or other data stores.
 */

export type NotificationType =
  | "agent_product_view"
  | "agent_checkout"
  | "plan_changed"
  | "onboarding_complete"
  | "enrichment_complete"
  | "system";

export interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  metadata?: Record<string, unknown>;
  read: boolean;
  createdAt: string;
}

export interface NotificationList {
  notifications: Notification[];
  updatedAt: string;
}

export interface INotificationRepository {
  // Read operations
  getNotificationList(shopDomain: string): Promise<NotificationList | null>;
  
  // Write operations
  saveNotificationList(shopDomain: string, list: NotificationList): Promise<void>;
}
