/**
 * A2A Inbox Service — Message History & Persistence
 * ──────────────────────────────────────────────────
 * Stores A2A messages and responses in Redis so merchants can
 * review agent-to-agent communication history in the dashboard.
 *
 * Features:
 *  - Persistent message log per merchant
 *  - Query by intent, agent, date range
 *  - Stats: messages received, top intents, top senders
 */

import { logger } from "../utils/logger.js";
import { RedisStore } from "../cache/redisClient.js";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface A2AInboxEntry {
  messageId: string;
  responseId: string;
  senderAgentId: string;
  intent: string;
  status: "success" | "error" | "pending" | "not_supported";
  payload: Record<string, unknown>;
  result: Record<string, unknown>;
  merchantDomain: string;
  timestamp: string;
  processingTimeMs: number;
}

export interface A2AInboxList {
  entries: A2AInboxEntry[];
  updatedAt: string;
}

export interface A2AInboxStats {
  totalMessages: number;
  last24h: number;
  last7d: number;
  byIntent: Record<string, number>;
  bySender: Record<string, number>;
  byStatus: Record<string, number>;
  avgProcessingTimeMs: number;
}

// ─── Redis Store ─────────────────────────────────────────────────────────────

const inboxStore = new RedisStore<A2AInboxList>(
  "a2a:inbox",
  86400 * 30 // 30-day TTL
);

const MAX_INBOX_ENTRIES = 200;

// ─── Core API ────────────────────────────────────────────────────────────────

/**
 * Log a new A2A message exchange to the merchant's inbox.
 */
export async function logA2AMessage(entry: A2AInboxEntry): Promise<void> {
  try {
    const existing = await inboxStore.get(entry.merchantDomain);
    const list: A2AInboxList = existing || {
      entries: [],
      updatedAt: new Date().toISOString(),
    };

    // Prepend (newest first) and cap
    list.entries.unshift(entry);
    if (list.entries.length > MAX_INBOX_ENTRIES) {
      list.entries = list.entries.slice(0, MAX_INBOX_ENTRIES);
    }
    list.updatedAt = new Date().toISOString();

    await inboxStore.set(entry.merchantDomain, list);

    logger.debug(
      { messageId: entry.messageId, intent: entry.intent, merchant: entry.merchantDomain },
      "[A2A Inbox] Message logged"
    );
  } catch (error) {
    logger.error({ error }, "[A2A Inbox] Failed to log message");
  }
}

/**
 * Get inbox messages for a merchant, with optional filters.
 */
export async function getA2AInbox(
  merchantDomain: string,
  options?: {
    limit?: number;
    intent?: string;
    senderAgentId?: string;
    since?: string; // ISO date
  }
): Promise<A2AInboxEntry[]> {
  try {
    const list = await inboxStore.get(merchantDomain);
    if (!list) return [];

    let entries = list.entries;

    // Apply filters
    if (options?.intent) {
      entries = entries.filter((e) => e.intent === options.intent);
    }
    if (options?.senderAgentId) {
      entries = entries.filter((e) => e.senderAgentId === options.senderAgentId);
    }
    if (options?.since) {
      const sinceTs = new Date(options.since).getTime();
      entries = entries.filter((e) => new Date(e.timestamp).getTime() >= sinceTs);
    }

    if (options?.limit) {
      entries = entries.slice(0, options.limit);
    }

    return entries;
  } catch (error) {
    logger.error({ error, merchant: merchantDomain }, "[A2A Inbox] Failed to get inbox");
    return [];
  }
}

/**
 * Get inbox statistics for a merchant.
 */
export async function getA2AInboxStats(merchantDomain: string): Promise<A2AInboxStats> {
  const defaultStats: A2AInboxStats = {
    totalMessages: 0,
    last24h: 0,
    last7d: 0,
    byIntent: {},
    bySender: {},
    byStatus: {},
    avgProcessingTimeMs: 0,
  };

  try {
    const list = await inboxStore.get(merchantDomain);
    if (!list || list.entries.length === 0) return defaultStats;

    const now = Date.now();
    const day = 86400000;
    let totalProcessingTime = 0;

    for (const entry of list.entries) {
      const entryTs = new Date(entry.timestamp).getTime();
      const ageMs = now - entryTs;

      if (ageMs < day) defaultStats.last24h++;
      if (ageMs < 7 * day) defaultStats.last7d++;

      defaultStats.byIntent[entry.intent] = (defaultStats.byIntent[entry.intent] || 0) + 1;
      defaultStats.bySender[entry.senderAgentId] = (defaultStats.bySender[entry.senderAgentId] || 0) + 1;
      defaultStats.byStatus[entry.status] = (defaultStats.byStatus[entry.status] || 0) + 1;
      totalProcessingTime += entry.processingTimeMs;
    }

    defaultStats.totalMessages = list.entries.length;
    defaultStats.avgProcessingTimeMs = Math.round(totalProcessingTime / list.entries.length);

    return defaultStats;
  } catch (error) {
    logger.error({ error, merchant: merchantDomain }, "[A2A Inbox] Failed to get stats");
    return defaultStats;
  }
}
