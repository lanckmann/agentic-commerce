/**
 * Redis implementation of IAuditLogRepository
 */

import { RedisStore } from "../../cache/redisClient.js";
import type {
  IAuditLogRepository,
  AuditLogEntry,
} from "../interfaces/IAuditLogRepository.js";

const AUDIT_TTL = 86400 * 90; // 90 days compliance retention

interface StatCounter {
  count: number;
}

export class RedisAuditLogRepository implements IAuditLogRepository {
  private readonly logStore: RedisStore<AuditLogEntry>;
  private readonly logListStore: RedisStore<string[]>;
  private readonly merchantLogStore: RedisStore<string[]>;
  private readonly statsStore: RedisStore<Record<string, number>>;

  constructor() {
    this.logStore = new RedisStore<AuditLogEntry>("audit:entry", AUDIT_TTL);
    this.logListStore = new RedisStore<string[]>("audit:list", AUDIT_TTL);
    this.merchantLogStore = new RedisStore<string[]>("audit:merchant", AUDIT_TTL);
    this.statsStore = new RedisStore<Record<string, number>>("audit:stats", AUDIT_TTL);
  }

  async saveEntry(entry: AuditLogEntry): Promise<void> {
    await this.logStore.set(entry.id, entry);
  }

  async getEntry(id: string): Promise<AuditLogEntry | null> {
    return this.logStore.get(id);
  }

  async addToGlobalList(id: string): Promise<void> {
    const globalList = (await this.logListStore.get("all")) || [];
    globalList.push(id);
    // Keep last 10,000 entries
    if (globalList.length > 10_000) {
      globalList.splice(0, globalList.length - 10_000);
    }
    await this.logListStore.set("all", globalList);
  }

  async addToMerchantList(merchantDomain: string, id: string): Promise<void> {
    const merchantList = (await this.merchantLogStore.get(merchantDomain)) || [];
    merchantList.push(id);
    if (merchantList.length > 5_000) {
      merchantList.splice(0, merchantList.length - 5_000);
    }
    await this.merchantLogStore.set(merchantDomain, merchantList);
  }

  async getGlobalIdList(): Promise<string[]> {
    return (await this.logListStore.get("all")) || [];
  }

  async getMerchantIdList(merchantDomain: string): Promise<string[]> {
    return (await this.merchantLogStore.get(merchantDomain)) || [];
  }

  async incrementStat(key: string): Promise<void> {
    const current = await this.statsStore.get(key);
    const statData = current as unknown as StatCounter | null;
    const count = statData?.count || 0;
    await this.statsStore.set(key, { count: count + 1 } as unknown as Record<string, number>);
  }

  async getStatValue(key: string): Promise<number> {
    const stat = await this.statsStore.get(key);
    const statData = stat as unknown as StatCounter | null;
    return statData?.count || 0;
  }
}
