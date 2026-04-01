/**
 * PrismaAuditLogRepository - Prisma implementation of IAuditLogRepository
 * 
 * Source of truth for audit logs. Uses PostgreSQL via Prisma.
 * Audit logs are compliance-critical and should always hit the database.
 */

import { prisma } from "../../database/prismaClient.js";
import { logger } from "../../utils/logger.js";
import type {
  IAuditLogRepository,
  AuditLogEntry,
} from "../interfaces/IAuditLogRepository.js";

// Type for Prisma AuditLog (matches schema)
interface PrismaAuditLog {
  id: string;
  action: string;
  severity: string;
  merchantId: string;
  actor: string;
  actorType: string;
  resource: string | null;
  resourceId: string | null;
  details: unknown;
  ip: string | null;
  userAgent: string | null;
  success: boolean;
  errorMessage: string | null;
  integrityHash: string | null;
  timestamp: Date;
  merchant?: { storeDomain: string };
}

/**
 * Convert Prisma AuditLog to AuditLogEntry.
 */
function dbToEntry(log: PrismaAuditLog): AuditLogEntry {
  return {
    id: log.id,
    timestamp: log.timestamp.toISOString(),
    action: log.action as AuditLogEntry["action"],
    severity: log.severity as AuditLogEntry["severity"],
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

/**
 * Prisma-based implementation of IAuditLogRepository.
 * PostgreSQL is the source of truth for audit logs.
 */
export class PrismaAuditLogRepository implements IAuditLogRepository {
  /**
   * Save an audit log entry.
   */
  async saveEntry(entry: AuditLogEntry): Promise<void> {
    // Get merchantId from domain
    const merchant = await prisma.merchant.findUnique({
      where: { storeDomain: entry.merchantDomain.toLowerCase() },
      select: { id: true },
    });

    if (!merchant) {
      logger.warn(
        { merchantDomain: entry.merchantDomain },
        "[PrismaAuditLogRepo] Merchant not found, skipping audit log"
      );
      return;
    }

    await prisma.auditLog.create({
      data: {
        id: entry.id,
        merchantId: merchant.id,
        action: entry.action,
        severity: entry.severity,
        actor: entry.actor,
        actorType: entry.actorType,
        resource: entry.resource || null,
        resourceId: entry.resourceId || null,
        details: entry.details ? JSON.parse(JSON.stringify(entry.details)) : undefined,
        ip: entry.ip || null,
        userAgent: entry.userAgent || null,
        success: entry.success,
        errorMessage: entry.errorMessage || null,
        integrityHash: entry.integrityHash || null,
        timestamp: new Date(entry.timestamp),
      },
    });

    logger.debug(
      { id: entry.id, action: entry.action },
      "[PrismaAuditLogRepo] Audit log saved"
    );
  }

  /**
   * Get an audit log entry by ID.
   */
  async getEntry(id: string): Promise<AuditLogEntry | null> {
    const log = await prisma.auditLog.findUnique({
      where: { id },
      include: { merchant: { select: { storeDomain: true } } },
    });

    return log ? dbToEntry(log as PrismaAuditLog) : null;
  }

  /**
   * Add entry ID to global list.
   * Note: In Prisma, this is handled by the database itself via timestamps.
   */
  async addToGlobalList(_id: string): Promise<void> {
    // No-op for Prisma - ordering is handled by timestamp index
  }

  /**
   * Add entry ID to merchant-specific list.
   * Note: In Prisma, this is handled by the database itself via foreign key.
   */
  async addToMerchantList(_merchantDomain: string, _id: string): Promise<void> {
    // No-op for Prisma - relation is handled by merchantId foreign key
  }

  /**
   * Get global list of audit log IDs.
   */
  async getGlobalIdList(): Promise<string[]> {
    const logs = await prisma.auditLog.findMany({
      select: { id: true },
      orderBy: { timestamp: "desc" },
      take: 10_000,
    });
    return logs.map((log: { id: string }) => log.id);
  }

  /**
   * Get merchant-specific list of audit log IDs.
   */
  async getMerchantIdList(merchantDomain: string): Promise<string[]> {
    const merchant = await prisma.merchant.findUnique({
      where: { storeDomain: merchantDomain.toLowerCase() },
      select: { id: true },
    });

    if (!merchant) return [];

    const logs = await prisma.auditLog.findMany({
      where: { merchantId: merchant.id },
      select: { id: true },
      orderBy: { timestamp: "desc" },
      take: 5_000,
    });
    return logs.map((log: { id: string }) => log.id);
  }

  /**
   * Increment a stat counter.
   * Note: Stats are computed from the database in Prisma implementation.
   */
  async incrementStat(_key: string): Promise<void> {
    // Stats are computed dynamically from the database
    // No need to maintain separate counters
  }

  /**
   * Get stat value.
   * Note: Computes stats dynamically from the database.
   */
  async getStatValue(key: string): Promise<number> {
    // Parse stat key to determine what to count
    // Format: "action:{action}" or "severity:{severity}" or "total"
    if (key === "total") {
      return prisma.auditLog.count();
    }

    if (key.startsWith("action:")) {
      const action = key.replace("action:", "");
      return prisma.auditLog.count({ where: { action } });
    }

    if (key.startsWith("severity:")) {
      const severity = key.replace("severity:", "");
      return prisma.auditLog.count({ where: { severity } });
    }

    return 0;
  }
}
