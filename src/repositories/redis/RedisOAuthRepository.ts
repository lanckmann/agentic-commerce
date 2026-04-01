/**
 * Redis implementation of IOAuthRepository
 */

import { RedisStore, TTL } from "../../cache/redisClient.js";
import type {
  IOAuthRepository,
  StoredAuthorizationCode,
  StoredAccessToken,
  PendingAuthSession,
} from "../interfaces/IOAuthRepository.js";

const PENDING_SESSION_TTL = 600; // 10 minutes

export class RedisOAuthRepository implements IOAuthRepository {
  private readonly authCodeStore: RedisStore<StoredAuthorizationCode>;
  private readonly accessTokenStore: RedisStore<StoredAccessToken>;
  private readonly pendingSessionStore: RedisStore<PendingAuthSession>;

  constructor() {
    this.authCodeStore = new RedisStore<StoredAuthorizationCode>(
      "oauth:code",
      TTL.OAUTH_CODE
    );
    this.accessTokenStore = new RedisStore<StoredAccessToken>(
      "oauth:token",
      TTL.ACCESS_TOKEN
    );
    this.pendingSessionStore = new RedisStore<PendingAuthSession>(
      "oauth:pending",
      PENDING_SESSION_TTL
    );
  }

  async saveAuthCode(code: string, data: StoredAuthorizationCode): Promise<void> {
    await this.authCodeStore.set(code, data);
  }

  async getAuthCode(code: string): Promise<StoredAuthorizationCode | null> {
    return this.authCodeStore.get(code);
  }

  async deleteAuthCode(code: string): Promise<void> {
    await this.authCodeStore.delete(code);
  }

  async saveAccessToken(token: string, data: StoredAccessToken): Promise<void> {
    await this.accessTokenStore.set(token, data);
  }

  async getAccessToken(token: string): Promise<StoredAccessToken | null> {
    return this.accessTokenStore.get(token);
  }

  async deleteAccessToken(token: string): Promise<void> {
    await this.accessTokenStore.delete(token);
  }

  async savePendingSession(
    sessionId: string,
    session: PendingAuthSession
  ): Promise<void> {
    await this.pendingSessionStore.set(sessionId, session);
  }

  async getPendingSession(sessionId: string): Promise<PendingAuthSession | null> {
    return this.pendingSessionStore.get(sessionId);
  }

  async deletePendingSession(sessionId: string): Promise<void> {
    await this.pendingSessionStore.delete(sessionId);
  }
}
