/**
 * Audit Log Service
 *
 * Records security-relevant events for compliance and debugging:
 * - Admin actions (config changes, key creation/revocation)
 * - API access (authentication, authorization failures)
 * - Data operations (exports, deletions)
 * - Security events (rate limit hits, suspicious activity)
 *
 * Architecture: Uses repository pattern for data access abstraction.
 * The service depends on IAuditLogRepository interface, allowing
 * future migration to PostgreSQL without modifying this code.
 */

import { computeAuditHmac, verifyAuditHmac } from "../lib/security.js";
import { getAuditLogRepository } from "../repositories/index.js";
import type { IAuditLogRepository } from "../repositories/interfaces/IAuditLogRepository.js";

// Re-export types from repository interface for backward compatibility
export type {
  AuditAction,
  AuditSeverity,
  AuditLogEntry,
  AuditLogQuery,
} from "../repositories/interfaces/IAuditLogRepository.js";

import type {
  AuditAction,
  AuditSeverity,
  AuditLogEntry,
  AuditLogQuery,
} from "../repositories/interfaces/IAuditLogRepository.js";

export interface AuditLogStats {
  totalEntries: number;
  bySeverity: Record<AuditSeverity, number>;
  byAction: Record<string, number>;
  recentCritical: AuditLogEntry[];
  failureRate: number;
}

// ── Repository Access ────────────────────────────────────────────

let _repository: IAuditLogRepository | null = null;

function getRepository(): IAuditLogRepository {
  if (!_repository) {
    _repository = getAuditLogRepository();
  }
  return _repository;
}

/**
 * Inject a custom repository (useful for testing)
 */
export function setAuditLogRepository(repo: IAuditLogRepository): void {
  _repository = repo;
}

let logCounter = 0;

// ── Core ─────────────────────────────────────────────────────────

/** Write an audit log entry */
export async function writeAuditLog(
  entry: Omit<AuditLogEntry, "id" | "timestamp">
): Promise<AuditLogEntry> {
  const repo = getRepository();
  logCounter++;
  const id = `audit_${Date.now()}_${logCounter}_${Math.random().toString(36).slice(2, 8)}`;

  const fullEntry: AuditLogEntry = {
    ...entry,
    id,
    timestamp: new Date().toISOString(),
  };

  // SECURITY FIX: Compute HMAC integrity hash over critical fields
  // This prevents tampering with audit log entries after creation
  fullEntry.integrityHash = computeAuditHmac(fullEntry);

  // Store entry via repository
  await repo.saveEntry(fullEntry);

  // Add to global and merchant lists
  await repo.addToGlobalList(id);
  await repo.addToMerchantList(entry.merchantDomain, id);

  // Update stats counters
  await repo.incrementStat(`severity:${entry.severity}`);
  await repo.incrementStat(`action:${entry.action}`);
  if (!entry.success) await repo.incrementStat("failures");
  await repo.incrementStat("total");

  return fullEntry;
}

// ── Convenience Loggers ──────────────────────────────────────────

/** Log a security event */
export async function logSecurityEvent(
  merchantDomain: string,
  action: AuditAction,
  details: Record<string, unknown>,
  severity: AuditSeverity = "warning",
  ip?: string
): Promise<AuditLogEntry> {
  return writeAuditLog({
    action,
    severity,
    merchantDomain,
    actor: "system",
    actorType: "system",
    details,
    ip,
    success: true,
  });
}

/** Log an admin action */
export async function logAdminAction(
  merchantDomain: string,
  action: AuditAction,
  resource: string,
  resourceId?: string,
  details?: Record<string, unknown>
): Promise<AuditLogEntry> {
  return writeAuditLog({
    action,
    severity: "info",
    merchantDomain,
    actor: merchantDomain,
    actorType: "merchant",
    resource,
    resourceId,
    details,
    success: true,
  });
}

/** Log an API access event */
export async function logApiAccess(
  merchantDomain: string,
  keyId: string,
  action: AuditAction,
  success: boolean,
  details?: Record<string, unknown>,
  errorMessage?: string
): Promise<AuditLogEntry> {
  return writeAuditLog({
    action,
    severity: success ? "info" : "warning",
    merchantDomain,
    actor: keyId,
    actorType: "apikey",
    details,
    success,
    errorMessage,
  });
}

/** Log an MCP tool call */
export async function logMcpToolCall(
  merchantDomain: string,
  agentId: string,
  toolName: string,
  success: boolean,
  durationMs?: number
): Promise<AuditLogEntry> {
  return writeAuditLog({
    action: "mcp.tool_call",
    severity: "info",
    merchantDomain,
    actor: agentId,
    actorType: "agent",
    resource: "mcp_tool",
    resourceId: toolName,
    details: { toolName, durationMs },
    success,
  });
}

// ── Query ────────────────────────────────────────────────────────

/** Query audit logs with filters */
export async function queryAuditLogs(query: AuditLogQuery = {}): Promise<AuditLogEntry[]> {
  const repo = getRepository();
  const limit = query.limit || 50;
  const offset = query.offset || 0;

  // Get the appropriate list
  let ids: string[];
  if (query.merchantDomain) {
    ids = await repo.getMerchantIdList(query.merchantDomain);
  } else {
    ids = await repo.getGlobalIdList();
  }

  // Reverse to get newest first
  ids = ids.slice().reverse();

  // Fetch entries and apply filters
  const results: AuditLogEntry[] = [];
  let skipped = 0;

  for (const id of ids) {
    if (results.length >= limit) break;

    const entry = await repo.getEntry(id);
    if (!entry) continue;

    // Apply filters
    if (query.action && entry.action !== query.action) continue;
    if (query.severity && entry.severity !== query.severity) continue;
    if (query.actor && entry.actor !== query.actor) continue;
    if (query.actorType && entry.actorType !== query.actorType) continue;
    if (query.success !== undefined && entry.success !== query.success) continue;
    if (query.startDate && entry.timestamp < query.startDate) continue;
    if (query.endDate && entry.timestamp > query.endDate) continue;

    if (skipped < offset) {
      skipped++;
      continue;
    }

    results.push(entry);
  }

  return results;
}

/** Get a single audit log entry */
export async function getAuditLogEntry(id: string): Promise<AuditLogEntry | null> {
  return getRepository().getEntry(id);
}

/**
 * Verify the integrity of an audit log entry.
 * Returns true if the HMAC matches, false if tampered or missing.
 */
export function verifyAuditLogIntegrity(entry: AuditLogEntry): boolean {
  if (!entry.integrityHash) {
    // Legacy entries without HMAC — cannot verify
    return false;
  }
  return verifyAuditHmac(entry, entry.integrityHash);
}

// ── Stats ────────────────────────────────────────────────────────

/** Get audit log statistics */
export async function getAuditLogStats(merchantDomain?: string): Promise<AuditLogStats> {
  const repo = getRepository();
  const total = (await repo.getStatValue("total")) || 0;
  const failures = (await repo.getStatValue("failures")) || 0;

  const severities: AuditSeverity[] = ["info", "warning", "error", "critical"];
  const bySeverity: Record<string, number> = {};
  for (const sev of severities) {
    bySeverity[sev] = (await repo.getStatValue(`severity:${sev}`)) || 0;
  }

  // Get top actions
  const actionKeys = [
    "auth.login", "auth.failed", "config.update", "apikey.create",
    "apikey.revoke", "mcp.tool_call", "security.rate_limit_hit",
  ];
  const byAction: Record<string, number> = {};
  for (const action of actionKeys) {
    const count = (await repo.getStatValue(`action:${action}`)) || 0;
    if (count > 0) byAction[action] = count;
  }

  // Get recent critical entries
  const recentCritical = await queryAuditLogs({
    merchantDomain,
    severity: "critical",
    limit: 5,
  });

  return {
    totalEntries: total,
    bySeverity: bySeverity as Record<AuditSeverity, number>,
    byAction,
    recentCritical,
    failureRate: total > 0 ? (failures / total) * 100 : 0,
  };
}
