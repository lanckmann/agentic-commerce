/**
 * Audit Log Repository
 * 
 * PostgreSQL-backed audit logging with the same API as the Redis-based service.
 * Provides efficient querying with proper indexing.
 */

import { prisma } from "../prismaClient.js";
import { getMerchantId } from "./merchantRepository.js";
import { computeAuditHmac, verifyAuditHmac } from "../../lib/security.js";
import { logger } from "../../utils/logger.js";
import { Prisma } from "@prisma/client";
import type { AuditLog } from "@prisma/client";

// ─────────────────────────────────────────────────────────────────────────────
// Types (compatible with existing AuditLogService)
// ─────────────────────────────────────────────────────────────────────────────

export type AuditAction =
  | "auth.login"
  | "auth.logout"
  | "auth.failed"
  | "auth.oauth_callback"
  | "config.update"
  | "config.billing_change"
  | "apikey.create"
  | "apikey.revoke"
  | "apikey.validate"
  | "apikey.rate_limited"
  | "template.install"
  | "template.uninstall"
  | "template.submit"
  | "loyalty.config_update"
  | "loyalty.points_earn"
  | "loyalty.points_redeem"
  | "data.export"
  | "data.delete"
  | "webhook.received"
  | "webhook.failed"
  | "security.rate_limit_hit"
  | "security.invalid_request"
  | "security.suspicious_activity"
  | "mcp.tool_call"
  | "a2a.message_received"
  | "a2a.message_sent"
  | "credential.decrypt"
  | "credential.migrate"
  | "token.refresh";

export type AuditSeverity = "info" | "warning" | "error" | "critical";

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: AuditAction;
  severity: AuditSeverity;
  merchantDomain: string;
  actor: string;
  actorType: "merchant" | "agent" | "apikey" | "system" | "customer";
  resource?: string;
  resourceId?: string;
  details?: Record<string, unknown>;
  ip?: string;
  userAgent?: string;
  success: boolean;
  errorMessage?: string;
  integrityHash?: string;
}

export interface AuditLogQuery {
  merchantDomain?: string;
  action?: AuditAction;
  severity?: AuditSeverity;
  actor?: string;
  actorType?: string;
  startDate?: string;
  endDate?: string;
  success?: boolean;
  limit?: number;
  offset?: number;
}

export interface AuditLogStats {
  totalEntries: number;
  bySeverity: Record<AuditSeverity, number>;
  byAction: Record<string, number>;
  recentCritical: AuditLogEntry[];
  failureRate: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function dbToEntry(log: AuditLog & { merchant?: { storeDomain: string } }): AuditLogEntry {
  return {
    id: log.id,
    timestamp: log.timestamp.toISOString(),
    action: log.action as AuditAction,
    severity: log.severity as AuditSeverity,
    merchantDomain: log.merchant?.storeDomain || "",
    actor: log.actor,
    actorType: log.actorType as AuditLogEntry["actorType"],
    resource: log.resource || undefined,
    resourceId: log.resourceId || undefined,
    details: log.details as Record<string, unknown> | undefined,
    ip: log.ip || undefined,
    userAgent: log.userAgent || undefined,
    success: log.success,
    errorMessage: log.errorMessage || undefined,
    integrityHash: log.integrityHash || undefined,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Repository Methods
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Write an audit log entry
 */
export async function writeAuditLog(
  entry: Omit<AuditLogEntry, "id" | "timestamp">
): Promise<AuditLogEntry> {
  const merchantId = await getMerchantId(entry.merchantDomain);

  if (!merchantId) {
    logger.warn(
      { merchantDomain: entry.merchantDomain },
      "[AuditRepo] Merchant not found, skipping audit log"
    );
    // Return a mock entry for backward compatibility
    return {
      ...entry,
      id: `skip_${Date.now()}`,
      timestamp: new Date().toISOString(),
    };
  }

  // Compute integrity hash
  const fullEntry: AuditLogEntry = {
    ...entry,
    id: "", // Will be set by DB
    timestamp: new Date().toISOString(),
  };
  const integrityHash = computeAuditHmac(fullEntry);

  const log = await prisma.auditLog.create({
    data: {
      merchantId,
      action: entry.action,
      severity: entry.severity,
      actor: entry.actor,
      actorType: entry.actorType,
      resource: entry.resource || null,
      resourceId: entry.resourceId || null,
      details: (entry.details ?? Prisma.JsonNull) as Prisma.InputJsonValue,
      ip: entry.ip || null,
      userAgent: entry.userAgent || null,
      success: entry.success,
      errorMessage: entry.errorMessage || null,
      integrityHash,
    },
    include: { merchant: { select: { storeDomain: true } } },
  });

  return dbToEntry(log);
}

/**
 * Query audit logs with filters
 */
export async function queryAuditLogs(query: AuditLogQuery = {}): Promise<AuditLogEntry[]> {
  const limit = query.limit || 50;
  const offset = query.offset || 0;

  const where: Prisma.AuditLogWhereInput = {};

  if (query.merchantDomain) {
    const merchantId = await getMerchantId(query.merchantDomain);
    if (merchantId) where.merchantId = merchantId;
  }
  if (query.action) where.action = query.action;
  if (query.severity) where.severity = query.severity;
  if (query.actor) where.actor = query.actor;
  if (query.actorType) where.actorType = query.actorType;
  if (query.success !== undefined) where.success = query.success;

  if (query.startDate || query.endDate) {
    where.timestamp = {};
    if (query.startDate) where.timestamp.gte = new Date(query.startDate);
    if (query.endDate) where.timestamp.lte = new Date(query.endDate);
  }

  const logs = await prisma.auditLog.findMany({
    where,
    include: { merchant: { select: { storeDomain: true } } },
    orderBy: { timestamp: "desc" },
    take: limit,
    skip: offset,
  });

  return logs.map(dbToEntry);
}

/**
 * Get a single audit log entry by ID
 */
export async function getAuditLogEntry(id: string): Promise<AuditLogEntry | null> {
  const log = await prisma.auditLog.findUnique({
    where: { id },
    include: { merchant: { select: { storeDomain: true } } },
  });

  return log ? dbToEntry(log) : null;
}

/**
 * Verify audit log integrity
 */
export function verifyAuditLogIntegrity(entry: AuditLogEntry): boolean {
  if (!entry.integrityHash) return false;
  return verifyAuditHmac(entry, entry.integrityHash);
}

/**
 * Get audit log statistics
 */
export async function getAuditLogStats(merchantDomain?: string): Promise<AuditLogStats> {
  const merchantId = merchantDomain ? await getMerchantId(merchantDomain) : null;
  const where: Prisma.AuditLogWhereInput = merchantId ? { merchantId } : {};

  // Total count
  const total = await prisma.auditLog.count({ where });

  // Failures count
  const failures = await prisma.auditLog.count({
    where: { ...where, success: false },
  });

  // By severity
  const severityCounts = await prisma.auditLog.groupBy({
    by: ["severity"],
    where,
    _count: { id: true },
  });

  const bySeverity: Record<AuditSeverity, number> = {
    info: 0,
    warning: 0,
    error: 0,
    critical: 0,
  };
  for (const { severity, _count } of severityCounts) {
    bySeverity[severity as AuditSeverity] = _count.id;
  }

  // By action (top 10)
  const actionCounts = await prisma.auditLog.groupBy({
    by: ["action"],
    where,
    _count: { id: true },
    orderBy: { _count: { id: "desc" } },
    take: 10,
  });

  const byAction: Record<string, number> = {};
  for (const { action, _count } of actionCounts) {
    byAction[action] = _count.id;
  }

  // Recent critical entries
  const criticalLogs = await prisma.auditLog.findMany({
    where: { ...where, severity: "critical" },
    include: { merchant: { select: { storeDomain: true } } },
    orderBy: { timestamp: "desc" },
    take: 5,
  });

  return {
    totalEntries: total,
    bySeverity,
    byAction,
    recentCritical: criticalLogs.map(dbToEntry),
    failureRate: total > 0 ? (failures / total) * 100 : 0,
  };
}

/**
 * Delete old audit logs (for retention policy)
 */
export async function deleteOldAuditLogs(retentionDays: number = 90): Promise<number> {
  const cutoff = new Date(Date.now() - retentionDays * 86400000);

  const result = await prisma.auditLog.deleteMany({
    where: { timestamp: { lt: cutoff } },
  });

  logger.info(
    { deletedCount: result.count, retentionDays },
    "[AuditRepo] Old audit logs deleted"
  );

  return result.count;
}
