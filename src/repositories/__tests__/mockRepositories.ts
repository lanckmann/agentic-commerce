/**
 * Mock Repository Implementations for Testing
 * 
 * These in-memory implementations can be used for unit testing services
 * without requiring a Redis connection.
 */

import type {
  IMerchantRepository,
  MerchantRecord,
  SessionMerchantBinding,
} from "../interfaces/IMerchantRepository.js";
import type {
  IAuditLogRepository,
  AuditLogEntry,
} from "../interfaces/IAuditLogRepository.js";
import type {
  IAnalyticsRepository,
  DailyFunnelStats,
  MerchantLifecycle,
} from "../interfaces/IAnalyticsRepository.js";
import type {
  IOAuthRepository,
  StoredAuthorizationCode,
  StoredAccessToken,
  PendingAuthSession,
} from "../interfaces/IOAuthRepository.js";
import type {
  IApiKeyRepository,
  DeveloperApiKey,
  ApiKeyLookup,
  ApiKeyUsageEntry,
} from "../interfaces/IApiKeyRepository.js";
import type {
  INotificationRepository,
  NotificationList,
} from "../interfaces/INotificationRepository.js";

// ── Mock Merchant Repository ────────────────────────────────────────────────

export class MockMerchantRepository implements IMerchantRepository {
  private merchants = new Map<string, MerchantRecord>();
  private legacyMerchants = new Map<string, MerchantRecord>();
  private sessionBindings = new Map<string, SessionMerchantBinding>();

  async saveMerchant(domain: string, record: MerchantRecord): Promise<void> {
    this.merchants.set(domain, record);
  }

  async getMerchant(domain: string): Promise<MerchantRecord | null> {
    return this.merchants.get(domain) || null;
  }

  async deleteMerchant(domain: string): Promise<void> {
    this.merchants.delete(domain);
  }

  async getLegacyMerchant(domain: string): Promise<MerchantRecord | null> {
    return this.legacyMerchants.get(domain) || null;
  }

  async saveSessionBinding(sessionId: string, binding: SessionMerchantBinding): Promise<void> {
    this.sessionBindings.set(sessionId, binding);
  }

  async getSessionBinding(sessionId: string): Promise<SessionMerchantBinding | null> {
    return this.sessionBindings.get(sessionId) || null;
  }

  async deleteSessionBinding(sessionId: string): Promise<void> {
    this.sessionBindings.delete(sessionId);
  }

  async scanMerchantKeys(): Promise<{ cursor: string; keys: string[] }> {
    return { cursor: "0", keys: Array.from(this.merchants.keys()) };
  }

  async getRawMerchantValue(): Promise<string | null> {
    return null;
  }

  // Test helpers
  clear(): void {
    this.merchants.clear();
    this.legacyMerchants.clear();
    this.sessionBindings.clear();
  }

  setLegacyMerchant(domain: string, record: MerchantRecord): void {
    this.legacyMerchants.set(domain, record);
  }
}

// ── Mock Audit Log Repository ───────────────────────────────────────────────

export class MockAuditLogRepository implements IAuditLogRepository {
  private entries = new Map<string, AuditLogEntry>();
  private globalList: string[] = [];
  private merchantLists = new Map<string, string[]>();
  private stats = new Map<string, number>();

  async saveEntry(entry: AuditLogEntry): Promise<void> {
    this.entries.set(entry.id, entry);
  }

  async getEntry(id: string): Promise<AuditLogEntry | null> {
    return this.entries.get(id) || null;
  }

  async addToGlobalList(id: string): Promise<void> {
    this.globalList.push(id);
    if (this.globalList.length > 10000) {
      this.globalList = this.globalList.slice(-10000);
    }
  }

  async addToMerchantList(merchantDomain: string, id: string): Promise<void> {
    const list = this.merchantLists.get(merchantDomain) || [];
    list.push(id);
    if (list.length > 5000) {
      this.merchantLists.set(merchantDomain, list.slice(-5000));
    } else {
      this.merchantLists.set(merchantDomain, list);
    }
  }

  async getGlobalIdList(): Promise<string[]> {
    return [...this.globalList];
  }

  async getMerchantIdList(merchantDomain: string): Promise<string[]> {
    return [...(this.merchantLists.get(merchantDomain) || [])];
  }

  async incrementStat(key: string): Promise<void> {
    this.stats.set(key, (this.stats.get(key) || 0) + 1);
  }

  async getStatValue(key: string): Promise<number> {
    return this.stats.get(key) || 0;
  }

  // Test helpers
  clear(): void {
    this.entries.clear();
    this.globalList = [];
    this.merchantLists.clear();
    this.stats.clear();
  }
}

// ── Mock Analytics Repository ───────────────────────────────────────────────

export class MockAnalyticsRepository implements IAnalyticsRepository {
  private dailyStats = new Map<string, DailyFunnelStats>();
  private agentStats = new Map<string, Record<string, number>>();
  private productStats = new Map<string, Record<string, number>>();
  private lifecycles = new Map<string, MerchantLifecycle>();
  private lifecycleIndex: string[] = [];

  async getDailyStats(merchantDomain: string, date: string): Promise<DailyFunnelStats | null> {
    return this.dailyStats.get(`${merchantDomain}:${date}`) || null;
  }

  async saveDailyStats(merchantDomain: string, date: string, stats: DailyFunnelStats): Promise<void> {
    this.dailyStats.set(`${merchantDomain}:${date}`, stats);
  }

  async getAgentStats(merchantDomain: string, agentId: string, date: string): Promise<Record<string, number> | null> {
    return this.agentStats.get(`${merchantDomain}:${agentId}:${date}`) || null;
  }

  async saveAgentStats(merchantDomain: string, agentId: string, date: string, stats: Record<string, number>): Promise<void> {
    this.agentStats.set(`${merchantDomain}:${agentId}:${date}`, stats);
  }

  async getProductStats(merchantDomain: string, productId: string, date: string): Promise<Record<string, number> | null> {
    return this.productStats.get(`${merchantDomain}:${productId}:${date}`) || null;
  }

  async saveProductStats(merchantDomain: string, productId: string, date: string, stats: Record<string, number>): Promise<void> {
    this.productStats.set(`${merchantDomain}:${productId}:${date}`, stats);
  }

  async getLifecycle(merchantDomain: string): Promise<MerchantLifecycle | null> {
    return this.lifecycles.get(merchantDomain) || null;
  }

  async saveLifecycle(merchantDomain: string, lifecycle: MerchantLifecycle): Promise<void> {
    this.lifecycles.set(merchantDomain, lifecycle);
  }

  async getLifecycleIndex(): Promise<string[]> {
    return [...this.lifecycleIndex];
  }

  async addToLifecycleIndex(merchantDomain: string): Promise<void> {
    if (!this.lifecycleIndex.includes(merchantDomain)) {
      this.lifecycleIndex.push(merchantDomain);
    }
  }

  // Test helpers
  clear(): void {
    this.dailyStats.clear();
    this.agentStats.clear();
    this.productStats.clear();
    this.lifecycles.clear();
    this.lifecycleIndex = [];
  }
}

// ── Mock OAuth Repository ───────────────────────────────────────────────────

export class MockOAuthRepository implements IOAuthRepository {
  private authCodes = new Map<string, StoredAuthorizationCode>();
  private accessTokens = new Map<string, StoredAccessToken>();
  private pendingSessions = new Map<string, PendingAuthSession>();

  async saveAuthCode(code: string, data: StoredAuthorizationCode): Promise<void> {
    this.authCodes.set(code, data);
  }

  async getAuthCode(code: string): Promise<StoredAuthorizationCode | null> {
    return this.authCodes.get(code) || null;
  }

  async deleteAuthCode(code: string): Promise<void> {
    this.authCodes.delete(code);
  }

  async saveAccessToken(token: string, data: StoredAccessToken): Promise<void> {
    this.accessTokens.set(token, data);
  }

  async getAccessToken(token: string): Promise<StoredAccessToken | null> {
    return this.accessTokens.get(token) || null;
  }

  async deleteAccessToken(token: string): Promise<void> {
    this.accessTokens.delete(token);
  }

  async savePendingSession(sessionId: string, session: PendingAuthSession): Promise<void> {
    this.pendingSessions.set(sessionId, session);
  }

  async getPendingSession(sessionId: string): Promise<PendingAuthSession | null> {
    return this.pendingSessions.get(sessionId) || null;
  }

  async deletePendingSession(sessionId: string): Promise<void> {
    this.pendingSessions.delete(sessionId);
  }

  // Test helpers
  clear(): void {
    this.authCodes.clear();
    this.accessTokens.clear();
    this.pendingSessions.clear();
  }
}

// ── Mock API Key Repository ─────────────────────────────────────────────────

export class MockApiKeyRepository implements IApiKeyRepository {
  private keys = new Map<string, DeveloperApiKey>();
  private merchantKeyIds = new Map<string, string[]>();
  private keyLookups = new Map<string, ApiKeyLookup>();
  private usage = new Map<string, ApiKeyUsageEntry[]>();

  async saveKey(merchantDomain: string, keyId: string, key: DeveloperApiKey): Promise<void> {
    this.keys.set(`${merchantDomain}:${keyId}`, key);
  }

  async getKey(merchantDomain: string, keyId: string): Promise<DeveloperApiKey | null> {
    return this.keys.get(`${merchantDomain}:${keyId}`) || null;
  }

  async getMerchantKeyIds(merchantDomain: string): Promise<string[]> {
    return [...(this.merchantKeyIds.get(merchantDomain) || [])];
  }

  async addKeyToMerchantList(merchantDomain: string, keyId: string): Promise<void> {
    const ids = this.merchantKeyIds.get(merchantDomain) || [];
    ids.push(keyId);
    this.merchantKeyIds.set(merchantDomain, ids);
  }

  async saveKeyLookup(hash: string, lookup: ApiKeyLookup): Promise<void> {
    this.keyLookups.set(hash, lookup);
  }

  async getKeyLookup(hash: string): Promise<ApiKeyLookup | null> {
    return this.keyLookups.get(hash) || null;
  }

  async getUsage(merchantDomain: string, keyId: string): Promise<ApiKeyUsageEntry[]> {
    return [...(this.usage.get(`${merchantDomain}:${keyId}`) || [])];
  }

  async saveUsage(merchantDomain: string, keyId: string, entries: ApiKeyUsageEntry[]): Promise<void> {
    this.usage.set(`${merchantDomain}:${keyId}`, entries);
  }

  // Test helpers
  clear(): void {
    this.keys.clear();
    this.merchantKeyIds.clear();
    this.keyLookups.clear();
    this.usage.clear();
  }
}

// ── Mock Notification Repository ────────────────────────────────────────────

export class MockNotificationRepository implements INotificationRepository {
  private notifications = new Map<string, NotificationList>();

  async getNotificationList(shopDomain: string): Promise<NotificationList | null> {
    return this.notifications.get(shopDomain) || null;
  }

  async saveNotificationList(shopDomain: string, list: NotificationList): Promise<void> {
    this.notifications.set(shopDomain, list);
  }

  // Test helpers
  clear(): void {
    this.notifications.clear();
  }
}
