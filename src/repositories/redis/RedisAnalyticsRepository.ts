/**
 * Redis implementation of IAnalyticsRepository
 */

import { RedisStore } from "../../cache/redisClient.js";
import type {
  IAnalyticsRepository,
  DailyFunnelStats,
  MerchantLifecycle,
} from "../interfaces/IAnalyticsRepository.js";

const ANALYTICS_TTL = 86400 * 90; // 90 days
const LIFECYCLE_TTL = 86400 * 180; // 180 days for cohort analysis
const LIFECYCLE_INDEX_KEY = "all_merchants";

export class RedisAnalyticsRepository implements IAnalyticsRepository {
  private readonly dailyStatsStore: RedisStore<DailyFunnelStats>;
  private readonly agentStatsStore: RedisStore<Record<string, number>>;
  private readonly productStatsStore: RedisStore<Record<string, number>>;
  private readonly lifecycleStore: RedisStore<MerchantLifecycle>;
  private readonly lifecycleIndexStore: RedisStore<string[]>;

  constructor() {
    this.dailyStatsStore = new RedisStore<DailyFunnelStats>(
      "analytics:daily",
      ANALYTICS_TTL
    );
    this.agentStatsStore = new RedisStore<Record<string, number>>(
      "analytics:agent",
      ANALYTICS_TTL
    );
    this.productStatsStore = new RedisStore<Record<string, number>>(
      "analytics:product",
      ANALYTICS_TTL
    );
    this.lifecycleStore = new RedisStore<MerchantLifecycle>(
      "analytics:lifecycle",
      LIFECYCLE_TTL
    );
    this.lifecycleIndexStore = new RedisStore<string[]>(
      "analytics:lifecycle:index",
      LIFECYCLE_TTL
    );
  }

  async getDailyStats(
    merchantDomain: string,
    date: string
  ): Promise<DailyFunnelStats | null> {
    const key = `${merchantDomain}:${date}`;
    return this.dailyStatsStore.get(key);
  }

  async saveDailyStats(
    merchantDomain: string,
    date: string,
    stats: DailyFunnelStats
  ): Promise<void> {
    const key = `${merchantDomain}:${date}`;
    await this.dailyStatsStore.set(key, stats);
  }

  async getAgentStats(
    merchantDomain: string,
    agentId: string,
    date: string
  ): Promise<Record<string, number> | null> {
    const key = `${merchantDomain}:${agentId}:${date}`;
    return this.agentStatsStore.get(key);
  }

  async saveAgentStats(
    merchantDomain: string,
    agentId: string,
    date: string,
    stats: Record<string, number>
  ): Promise<void> {
    const key = `${merchantDomain}:${agentId}:${date}`;
    await this.agentStatsStore.set(key, stats);
  }

  async getProductStats(
    merchantDomain: string,
    productId: string,
    date: string
  ): Promise<Record<string, number> | null> {
    const key = `${merchantDomain}:${productId}:${date}`;
    return this.productStatsStore.get(key);
  }

  async saveProductStats(
    merchantDomain: string,
    productId: string,
    date: string,
    stats: Record<string, number>
  ): Promise<void> {
    const key = `${merchantDomain}:${productId}:${date}`;
    await this.productStatsStore.set(key, stats);
  }

  async getLifecycle(merchantDomain: string): Promise<MerchantLifecycle | null> {
    return this.lifecycleStore.get(merchantDomain);
  }

  async saveLifecycle(
    merchantDomain: string,
    lifecycle: MerchantLifecycle
  ): Promise<void> {
    await this.lifecycleStore.set(merchantDomain, lifecycle);
  }

  async getLifecycleIndex(): Promise<string[]> {
    return (await this.lifecycleIndexStore.get(LIFECYCLE_INDEX_KEY)) || [];
  }

  async addToLifecycleIndex(merchantDomain: string): Promise<void> {
    const index = await this.getLifecycleIndex();
    if (!index.includes(merchantDomain)) {
      index.push(merchantDomain);
      await this.lifecycleIndexStore.set(LIFECYCLE_INDEX_KEY, index);
    }
  }
}
