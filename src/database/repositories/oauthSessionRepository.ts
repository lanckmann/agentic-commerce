/**
 * OAuth Session Repository
 * 
 * PostgreSQL-backed Shopify OAuth session storage.
 * Replaces Redis session storage for durability.
 */

import { prisma } from "../prismaClient.js";
import { Prisma } from "@prisma/client";
import { getMerchantId, upsertMerchant } from "./merchantRepository.js";
import { encrypt, decrypt } from "../../lib/encryption.js";
import { logger } from "../../utils/logger.js";
import type { OAuthSession } from "@prisma/client";

// ─────────────────────────────────────────────────────────────────────────────
// Types (compatible with Shopify SDK SessionStorage)
// ─────────────────────────────────────────────────────────────────────────────

export interface ShopifySessionData {
  id: string;
  shop: string;
  state: string;
  isOnline: boolean;
  scope?: string;
  expires?: Date;
  accessToken?: string;
  onlineAccessInfo?: Record<string, unknown>;
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function dbToSession(session: OAuthSession): ShopifySessionData {
  return {
    id: session.id,
    shop: session.shop,
    state: session.state,
    isOnline: session.isOnline,
    scope: session.scope || undefined,
    expires: session.expiresAt || undefined,
    accessToken: session.encryptedAccessToken
      ? decrypt(session.encryptedAccessToken)
      : undefined,
    onlineAccessInfo: session.onlineAccessInfo as Record<string, unknown> | undefined,
  };
}

function normalizeDomain(domain: string): string {
  return domain.replace(/^https?:\/\//, "").toLowerCase().trim();
}

// ─────────────────────────────────────────────────────────────────────────────
// Repository Methods (Shopify SessionStorage interface)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Store a session
 */
export async function storeSession(session: ShopifySessionData): Promise<boolean> {
  try {
    const shop = normalizeDomain(session.shop);
    
    // Ensure merchant exists
    let merchantId = await getMerchantId(shop);
    if (!merchantId) {
      // Create minimal merchant record
      const merchant = await upsertMerchant({
        credentials: {
          storeDomain: shop,
          accessToken: session.accessToken || "",
          storefrontAccessToken: "",
        },
        authorizedAgentIds: [],
        enabled: true,
        registeredAt: new Date().toISOString(),
      });
      merchantId = merchant.id;
    }

    await prisma.oAuthSession.upsert({
      where: { id: session.id },
      create: {
        id: session.id,
        merchantId,
        shop,
        state: session.state,
        isOnline: session.isOnline,
        scope: session.scope || null,
        encryptedAccessToken: session.accessToken
          ? encrypt(session.accessToken)
          : null,
        onlineAccessInfo: (session.onlineAccessInfo ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        expiresAt: session.expires || null,
      },
      update: {
        shop,
        state: session.state,
        isOnline: session.isOnline,
        scope: session.scope || null,
        encryptedAccessToken: session.accessToken
          ? encrypt(session.accessToken)
          : null,
        onlineAccessInfo: (session.onlineAccessInfo ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        expiresAt: session.expires || null,
      },
    });

    return true;
  } catch (error) {
    logger.error({ error, sessionId: session.id }, "[OAuthRepo] Failed to store session");
    return false;
  }
}

/**
 * Load a session by ID
 */
export async function loadSession(id: string): Promise<ShopifySessionData | undefined> {
  try {
    const session = await prisma.oAuthSession.findUnique({
      where: { id },
    });

    if (!session) return undefined;

    return dbToSession(session);
  } catch (error) {
    logger.error({ error, sessionId: id }, "[OAuthRepo] Failed to load session");
    return undefined;
  }
}

/**
 * Delete a session by ID
 */
export async function deleteSession(id: string): Promise<boolean> {
  try {
    await prisma.oAuthSession.delete({
      where: { id },
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Delete multiple sessions
 */
export async function deleteSessions(ids: string[]): Promise<boolean> {
  try {
    await prisma.oAuthSession.deleteMany({
      where: { id: { in: ids } },
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Find sessions by shop domain
 */
export async function findSessionsByShop(shop: string): Promise<ShopifySessionData[]> {
  try {
    const normalizedShop = normalizeDomain(shop);
    const sessions = await prisma.oAuthSession.findMany({
      where: { shop: normalizedShop },
    });

    return sessions.map(dbToSession);
  } catch (error) {
    logger.error({ error, shop }, "[OAuthRepo] Failed to find sessions");
    return [];
  }
}

/**
 * Delete expired sessions (cleanup job)
 */
export async function deleteExpiredSessions(): Promise<number> {
  const result = await prisma.oAuthSession.deleteMany({
    where: {
      expiresAt: { lt: new Date() },
    },
  });

  if (result.count > 0) {
    logger.info({ count: result.count }, "[OAuthRepo] Expired sessions deleted");
  }

  return result.count;
}

// ─────────────────────────────────────────────────────────────────────────────
// Shopify SDK Compatible Storage Class
// ─────────────────────────────────────────────────────────────────────────────

/**
 * PostgreSQL-backed session storage for Shopify SDK
 */
export class PostgresSessionStorage {
  async storeSession(session: ShopifySessionData): Promise<boolean> {
    return storeSession(session);
  }

  async loadSession(id: string): Promise<ShopifySessionData | undefined> {
    return loadSession(id);
  }

  async deleteSession(id: string): Promise<boolean> {
    return deleteSession(id);
  }

  async deleteSessions(ids: string[]): Promise<boolean> {
    return deleteSessions(ids);
  }

  async findSessionsByShop(shop: string): Promise<ShopifySessionData[]> {
    return findSessionsByShop(shop);
  }
}
