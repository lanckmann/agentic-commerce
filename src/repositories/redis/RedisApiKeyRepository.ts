/**
 * Redis implementation of IApiKeyRepository
 */

import { RedisStore } from "../../cache/redisClient.js";
import type {
  IApiKeyRepository,
  DeveloperApiKey,
  ApiKeyLookup,
  ApiKeyUsageEntry,
} from "../interfaces/IApiKeyRepository.js";

const KEY_TTL = 86400 * 365; // 1 year
const USAGE_TTL = 86400 * 30; // 30 days

export class RedisApiKeyRepository implements IApiKeyRepository {
  private readonly keyStore: RedisStore<DeveloperApiKey>;
  private readonly keyListStore: RedisStore<{ keyIds: string[] }>;
  private readonly usageStore: RedisStore<{ requests: ApiKeyUsageEntry[] }>;
  private readonly keyLookupStore: RedisStore<ApiKeyLookup>;

  constructor() {
    this.keyStore = new RedisStore<DeveloperApiKey>("devapi:key", KEY_TTL);
    this.keyListStore = new RedisStore<{ keyIds: string[] }>("devapi:keys", KEY_TTL);
    this.usageStore = new RedisStore<{ requests: ApiKeyUsageEntry[] }>(
      "devapi:usage",
      USAGE_TTL
    );
    this.keyLookupStore = new RedisStore<ApiKeyLookup>("devapi:lookup", KEY_TTL);
  }

  async saveKey(
    merchantDomain: string,
    keyId: string,
    key: DeveloperApiKey
  ): Promise<void> {
    await this.keyStore.set(`${merchantDomain}:${keyId}`, key);
  }

  async getKey(
    merchantDomain: string,
    keyId: string
  ): Promise<DeveloperApiKey | null> {
    return this.keyStore.get(`${merchantDomain}:${keyId}`);
  }

  async getMerchantKeyIds(merchantDomain: string): Promise<string[]> {
    const list = await this.keyListStore.get(merchantDomain);
    return list?.keyIds || [];
  }

  async addKeyToMerchantList(
    merchantDomain: string,
    keyId: string
  ): Promise<void> {
    const list = (await this.keyListStore.get(merchantDomain)) || { keyIds: [] };
    list.keyIds.push(keyId);
    await this.keyListStore.set(merchantDomain, list);
  }

  async saveKeyLookup(hash: string, lookup: ApiKeyLookup): Promise<void> {
    await this.keyLookupStore.set(hash, lookup);
  }

  async getKeyLookup(hash: string): Promise<ApiKeyLookup | null> {
    return this.keyLookupStore.get(hash);
  }

  async getUsage(
    merchantDomain: string,
    keyId: string
  ): Promise<ApiKeyUsageEntry[]> {
    const usageKey = `${merchantDomain}:${keyId}`;
    const data = await this.usageStore.get(usageKey);
    return data?.requests || [];
  }

  async saveUsage(
    merchantDomain: string,
    keyId: string,
    entries: ApiKeyUsageEntry[]
  ): Promise<void> {
    const usageKey = `${merchantDomain}:${keyId}`;
    await this.usageStore.set(usageKey, { requests: entries });
  }
}
