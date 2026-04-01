/**
 * Redis implementation of IMerchantRepository
 */

import { RedisStore, getRedisClient } from "../../cache/redisClient.js";
import { EncryptedRedisStore } from "../../cache/encryptedRedisStore.js";
import type {
  IMerchantRepository,
  MerchantRecord,
  SessionMerchantBinding,
} from "../interfaces/IMerchantRepository.js";

const MERCHANT_TTL = 86400 * 30; // 30 days
const SESSION_BINDING_TTL = 86400; // 24 hours

export class RedisMerchantRepository implements IMerchantRepository {
  private readonly merchantStore: EncryptedRedisStore<MerchantRecord>;
  private readonly legacyPlaintextStore: RedisStore<MerchantRecord>;
  private readonly sessionBindingStore: RedisStore<SessionMerchantBinding>;

  constructor() {
    this.merchantStore = new EncryptedRedisStore<MerchantRecord>(
      "merchant:config",
      MERCHANT_TTL
    );
    this.legacyPlaintextStore = new RedisStore<MerchantRecord>(
      "merchant:config",
      MERCHANT_TTL
    );
    this.sessionBindingStore = new RedisStore<SessionMerchantBinding>(
      "merchant:session",
      SESSION_BINDING_TTL
    );
  }

  async saveMerchant(domain: string, record: MerchantRecord): Promise<void> {
    await this.merchantStore.set(domain, record);
  }

  async getMerchant(domain: string): Promise<MerchantRecord | null> {
    return this.merchantStore.get(domain);
  }

  async deleteMerchant(domain: string): Promise<void> {
    await this.merchantStore.delete(domain);
  }

  async getLegacyMerchant(domain: string): Promise<MerchantRecord | null> {
    return this.legacyPlaintextStore.get(domain);
  }

  async saveSessionBinding(
    sessionId: string,
    binding: SessionMerchantBinding
  ): Promise<void> {
    await this.sessionBindingStore.set(sessionId, binding);
  }

  async getSessionBinding(
    sessionId: string
  ): Promise<SessionMerchantBinding | null> {
    return this.sessionBindingStore.get(sessionId);
  }

  async deleteSessionBinding(sessionId: string): Promise<void> {
    await this.sessionBindingStore.delete(sessionId);
  }

  async scanMerchantKeys(
    pattern: string,
    count: number
  ): Promise<{ cursor: string; keys: string[] }> {
    const client = getRedisClient();
    const prefix = "merchant:config:";
    const [nextCursor, keys] = await client.scan(
      "0",
      "MATCH",
      `${prefix}${pattern}`,
      "COUNT",
      count
    );
    return { cursor: nextCursor, keys };
  }

  async getRawMerchantValue(key: string): Promise<string | null> {
    const client = getRedisClient();
    return client.get(key);
  }
}
