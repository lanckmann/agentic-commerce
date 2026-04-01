/**
 * Export Service
 *
 * Generates CSV and JSON data exports for:
 * - Analytics data (funnel, conversions, revenue)
 * - Audit logs
 * - API usage reports
 */

import { RedisStore } from "../cache/redisClient.js";
import { sanitizeCSVField } from "../lib/security.js";

// Type for stat counter stored in Redis
interface StatCounter {
  count: number;
}

// ── Types ────────────────────────────────────────────────────────

export type ExportFormat = "csv" | "json";

export type ExportType =
  | "analytics_funnel"
  | "analytics_revenue"
  | "audit_logs"
  | "api_usage"
  | "webhook_history";

export interface ExportRequest {
  id: string;
  type: ExportType;
  format: ExportFormat;
  merchantDomain: string;
  filters?: Record<string, unknown>;
  status: "pending" | "processing" | "completed" | "failed";
  createdAt: string;
  completedAt?: string;
  rowCount?: number;
  fileSizeBytes?: number;
  data?: string;              // The exported data as string
  error?: string;
}

export interface ExportStats {
  totalExports: number;
  byType: Record<string, number>;
  byFormat: Record<string, number>;
  recentExports: Array<{
    id: string;
    type: ExportType;
    format: ExportFormat;
    status: string;
    createdAt: string;
    rowCount?: number;
  }>;
}

// ── Stores ───────────────────────────────────────────────────────

// Export requests: TTL = 7 days (exports expire after a week)
const exportStore = new RedisStore<ExportRequest>("export:request", 86400 * 7);
// Export ID list per merchant: TTL = 30 days
const exportListStore = new RedisStore<string[]>("export:list", 86400 * 30);
// Export stats: TTL = 90 days
const exportStatsStore = new RedisStore<Record<string, number>>("export:stats", 86400 * 90);

let exportCounter = 0;

// ── CSV Utilities ────────────────────────────────────────────────

/** Convert an array of objects to CSV string */
export function toCSV(data: Record<string, unknown>[], columns?: string[]): string {
  if (data.length === 0) return "";

  const cols = columns || Object.keys(data[0]);
  const header = cols.map(escapeCSVField).join(",");

  const rows = data.map((row) =>
    cols.map((col) => escapeCSVField(String(row[col] ?? ""))).join(",")
  );

  return [header, ...rows].join("\n");
}

function escapeCSVField(value: string): string {
  // SECURITY FIX: Sanitize against CSV injection (formula execution in Excel/Sheets)
  // Prefixes dangerous characters (=, +, -, @, tab, CR) with a single quote
  const sanitized = sanitizeCSVField(value);

  if (sanitized.includes(",") || sanitized.includes('"') || sanitized.includes("\n")) {
    return `"${sanitized.replace(/"/g, '""')}"`;
  }
  return sanitized;
}

// ── Export Creation ──────────────────────────────────────────────

/** Create a new export request */
export async function createExport(
  type: ExportType,
  format: ExportFormat,
  merchantDomain: string,
  filters?: Record<string, unknown>
): Promise<ExportRequest> {
  exportCounter++;
  const id = `exp_${Date.now()}_${exportCounter}`;

  const request: ExportRequest = {
    id,
    type,
    format,
    merchantDomain,
    filters,
    status: "pending",
    createdAt: new Date().toISOString(),
  };

  await exportStore.set(id, request);

  const list = (await exportListStore.get(merchantDomain)) || [];
  list.push(id);
  if (list.length > 100) list.splice(0, list.length - 100);
  await exportListStore.set(merchantDomain, list);

  return request;
}

/** Get an export request by ID */
export async function getExport(id: string): Promise<ExportRequest | null> {
  return exportStore.get(id);
}

/** List exports for a merchant */
export async function listExports(merchantDomain: string): Promise<ExportRequest[]> {
  const ids = (await exportListStore.get(merchantDomain)) || [];
  const exports: ExportRequest[] = [];

  for (const id of ids.slice().reverse()) {
    const exp = await exportStore.get(id);
    if (exp) {
      // Don't include the full data in listings
      exports.push({ ...exp, data: undefined });
    }
  }

  return exports;
}

// ── Export Generators ────────────────────────────────────────────

/** Generate analytics funnel export */
export function generateAnalyticsFunnelExport(
  funnelData: Record<string, unknown>[],
  format: ExportFormat
): { data: string; rowCount: number } {
  if (format === "csv") {
    const csv = toCSV(funnelData, ["date", "ai_views", "ai_carts", "ai_orders", "conversion_rate"]);
    return { data: csv, rowCount: funnelData.length };
  }
  return { data: JSON.stringify(funnelData, null, 2), rowCount: funnelData.length };
}

/** Generate audit log export */
export function generateAuditLogExport(
  logs: Record<string, unknown>[],
  format: ExportFormat
): { data: string; rowCount: number } {
  const columns = ["id", "timestamp", "action", "severity", "actor", "actorType", "resource", "success", "errorMessage"];
  if (format === "csv") {
    return { data: toCSV(logs, columns), rowCount: logs.length };
  }
  return { data: JSON.stringify(logs, null, 2), rowCount: logs.length };
}

/** Generate API usage export */
export function generateApiUsageExport(
  usage: Record<string, unknown>[],
  format: ExportFormat
): { data: string; rowCount: number } {
  const columns = ["keyId", "keyName", "date", "requests", "errors", "avgLatencyMs"];
  if (format === "csv") {
    return { data: toCSV(usage, columns), rowCount: usage.length };
  }
  return { data: JSON.stringify(usage, null, 2), rowCount: usage.length };
}

// ── Process Export ───────────────────────────────────────────────

/**
 * Process an export request with provided data.
 * This is called by route handlers that fetch the appropriate data.
 */
export async function processExport(
  exportId: string,
  rawData: Record<string, unknown>[]
): Promise<ExportRequest> {
  const exp = await exportStore.get(exportId);
  if (!exp) throw new Error("Export not found");

  exp.status = "processing";
  await exportStore.set(exportId, exp);

  try {
    let result: { data: string; rowCount: number };

    switch (exp.type) {
      case "analytics_funnel":
      case "analytics_revenue":
        result = generateAnalyticsFunnelExport(rawData, exp.format);
        break;
      case "audit_logs":
        result = generateAuditLogExport(rawData, exp.format);
        break;
      case "api_usage":
        result = generateApiUsageExport(rawData, exp.format);
        break;
      default:
        result = {
          data: exp.format === "csv" ? toCSV(rawData) : JSON.stringify(rawData, null, 2),
          rowCount: rawData.length,
        };
    }

    exp.status = "completed";
    exp.completedAt = new Date().toISOString();
    exp.rowCount = result.rowCount;
    exp.data = result.data;
    exp.fileSizeBytes = Buffer.byteLength(result.data, "utf-8");

    await exportStore.set(exportId, exp);
    await incrementExportStat(`type:${exp.type}`);
    await incrementExportStat(`format:${exp.format}`);
    await incrementExportStat("total");

    return exp;
  } catch (err: unknown) {
    exp.status = "failed";
    exp.error = err instanceof Error ? err.message : String(err);
    await exportStore.set(exportId, exp);
    return exp;
  }
}

// ── Stats ────────────────────────────────────────────────────────

/** Get export statistics */
export async function getExportStats(merchantDomain: string): Promise<ExportStats> {
  const exports = await listExports(merchantDomain);
  const total = (await getExportStatValue("total")) || 0;

  const types = ["analytics_funnel", "analytics_revenue", "audit_logs", "api_usage", "webhook_history"];
  const byType: Record<string, number> = {};
  for (const type of types) {
    const count = (await getExportStatValue(`type:${type}`)) || 0;
    if (count > 0) byType[type] = count;
  }

  const byFormat: Record<string, number> = {};
  for (const fmt of ["csv", "json"]) {
    const count = (await getExportStatValue(`format:${fmt}`)) || 0;
    if (count > 0) byFormat[fmt] = count;
  }

  return {
    totalExports: total,
    byType,
    byFormat,
    recentExports: exports.slice(0, 10).map((e) => ({
      id: e.id,
      type: e.type,
      format: e.format,
      status: e.status,
      createdAt: e.createdAt,
      rowCount: e.rowCount,
    })),
  };
}

// ── Helpers ──────────────────────────────────────────────────────

async function incrementExportStat(key: string): Promise<void> {
  const current = await exportStatsStore.get(key);
  const statData = current as unknown as StatCounter | null;
  const count = statData?.count || 0;
  await exportStatsStore.set(key, { count: count + 1 } as Record<string, number>);
}

async function getExportStatValue(key: string): Promise<number> {
  const stat = await exportStatsStore.get(key);
  const statData = stat as unknown as StatCounter | null;
  return statData?.count || 0;
}
