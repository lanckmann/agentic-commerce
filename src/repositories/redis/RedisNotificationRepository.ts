/**
 * Redis implementation of INotificationRepository
 */

import { RedisStore } from "../../cache/redisClient.js";
import type {
  INotificationRepository,
  NotificationList,
} from "../interfaces/INotificationRepository.js";

const NOTIFICATION_TTL = 86400 * 7; // 7 days

export class RedisNotificationRepository implements INotificationRepository {
  private readonly notificationStore: RedisStore<NotificationList>;

  constructor() {
    this.notificationStore = new RedisStore<NotificationList>(
      "notifications",
      NOTIFICATION_TTL
    );
  }

  async getNotificationList(shopDomain: string): Promise<NotificationList | null> {
    return this.notificationStore.get(shopDomain);
  }

  async saveNotificationList(
    shopDomain: string,
    list: NotificationList
  ): Promise<void> {
    await this.notificationStore.set(shopDomain, list);
  }
}
