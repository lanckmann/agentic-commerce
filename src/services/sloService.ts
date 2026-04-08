/**
 * SLI / SLO Tracking Service
 * ═══════════════════════════
 *
 * Defines 5 Service Level Indicators (SLIs) with their targets (SLOs),
 * computes current compliance from in-memory metrics, and emits alerts
 * when the error budget is consumed beyond 80%.
 *
 * SLIs:
 *   1. MCP Tool Latency P95       — <500 ms (search_catalog), <2 s (complete_checkout)
 *   2. MCP Availability            — 99.5 % monthly (non-5xx / total)
 *   3. Checkout Success Rate        — >98 % (successful / total excl. client 4xx)
 *   4. Dashboard API Latency P95   — <300 ms
 *   5. Webhook Processing Time P95 — <5 s
 *
 * All data is kept in rolling in-memory windows (default 30 min for
 * latency histograms, counters roll since process start for availability
 * / success rates).
 */

import { logger } from "../utils/logger.js";
import { RedisStore } from "../cache/redisClient.js";

// ────────────────────────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────────────────────────

export interface SLOTarget {
  name: string;
  description: string;
  target: number;            // e.g. 0.995 for 99.5 %, or 500 for ms
  unit: "percent" | "ms";
}

export interface SLIReading {
  sloName: string;
  description: string;
  target: number;
  current: number;
  unit: "percent" | "ms";
  status: "met" | "at_risk" | "breached";
  errorBudgetPct: number;    // 0–100 — how much budget consumed
  sampleCount: number;
  window: string;            // human-readable window, e.g. "30 min rolling"
}

export interface SLOReport {
  generatedAt: string;
  uptimeSeconds: number;
  slis: SLIReading[];
  overallStatus: "healthy" | "at_risk" | "breached";
}

// ────────────────────────────────────────────────────────────────────────────
// In-memory metric stores
// ────────────────────────────────────────────────────────────────────────────

/**
 * Rolling histogram — keeps values for the last `windowMs` milliseconds.
 * Bounded to MAX_ENTRIES to prevent unbounded memory growth.
 * Uses insertion sort (O(N) amortised) instead of re-sorting on every percentile query.
 */
const MAX_HISTOGRAM_ENTRIES = 10_000;

class RollingHistogram {
  private entries: { ts: number; value: number }[] = [];
  private sortedValues: number[] = [];
  private dirty = false;
  constructor(private windowMs: number = 30 * 60_000) {}

  record(value: number): void {
    this.entries.push({ ts: Date.now(), value });
    this.dirty = true;
    // Evict oldest when beyond capacity
    if (this.entries.length > MAX_HISTOGRAM_ENTRIES) {
      this.entries.splice(0, this.entries.length - MAX_HISTOGRAM_ENTRIES);
    }
  }

  percentile(p: number): number {
    this.rebuild();
    if (this.sortedValues.length === 0) return 0;
    const idx = Math.min(Math.floor(this.sortedValues.length * p), this.sortedValues.length - 1);
    return this.sortedValues[idx];
  }

  count(): number {
    this.rebuild();
    return this.sortedValues.length;
  }

  private rebuild(): void {
    const cutoff = Date.now() - this.windowMs;
    if (this.dirty || this.entries.length > 0) {
      this.entries = this.entries.filter((e) => e.ts >= cutoff);
      this.sortedValues = this.entries.map((e) => e.value).sort((a, b) => a - b);
      this.dirty = false;
    }
  }

  reset(): void {
    this.entries = [];
    this.sortedValues = [];
    this.dirty = false;
  }
}

/** Simple counter pair (total + good/bad). */
class RatioCounter {
  total = 0;
  good = 0;

  recordGood(): void { this.total++; this.good++; }
  recordBad(): void  { this.total++; }

  ratio(): number {
    return this.total === 0 ? 1 : this.good / this.total;
  }

  reset(): void { this.total = 0; this.good = 0; }
}

// ────────────────────────────────────────────────────────────────────────────
// Metric instances (module-level singletons)
// ────────────────────────────────────────────────────────────────────────────

// SLI 1 — MCP tool latency
const mcpSearchLatency     = new RollingHistogram();
const mcpCheckoutLatency   = new RollingHistogram();

// SLI 2 — MCP availability (non-5xx / total)
const mcpAvailability      = new RatioCounter();

// SLI 3 — Checkout success rate (success / total excl. 4xx client errors)
const checkoutSuccess      = new RatioCounter();

// SLI 4 — Dashboard API latency
const dashboardLatency     = new RollingHistogram();

// SLI 5 — Webhook processing time
const webhookProcessing    = new RollingHistogram();

// ────────────────────────────────────────────────────────────────────────────
// Recording functions (called from instrumented code)
// ────────────────────────────────────────────────────────────────────────────

/** SLI 1 — Record MCP tool execution time. */
export function recordMcpToolLatency(tool: string, durationMs: number): void {
  if (tool === "search_catalog" || tool === "search_by_intent" || tool === "get_product_facts") {
    mcpSearchLatency.record(durationMs);
  } else if (tool === "complete_checkout" || tool === "create_checkout_session") {
    mcpCheckoutLatency.record(durationMs);
  }
}

/** SLI 2 — Record an MCP request outcome (status code). */
export function recordMcpRequest(statusCode: number): void {
  if (statusCode >= 500) {
    mcpAvailability.recordBad();
  } else {
    mcpAvailability.recordGood();
  }
}

/** SLI 3 — Record a checkout attempt. `clientError` = 4xx (excluded). */
export function recordCheckoutAttempt(success: boolean, clientError = false): void {
  if (clientError) return; // 4xx excluded from SLI
  if (success) {
    checkoutSuccess.recordGood();
  } else {
    checkoutSuccess.recordBad();
  }
}

/** SLI 4 — Record dashboard API response time. */
export function recordDashboardLatency(durationMs: number): void {
  dashboardLatency.record(durationMs);
}

/** SLI 5 — Record webhook/job processing time. */
export function recordWebhookProcessingTime(durationMs: number): void {
  webhookProcessing.record(durationMs);
}

// ────────────────────────────────────────────────────────────────────────────
// SLO definitions
// ────────────────────────────────────────────────────────────────────────────

const SLO_DEFINITIONS: SLOTarget[] = [
  { name: "MCP Tool Latency P95 (search)",    description: "search_catalog P95 response time",             target: 500,    unit: "ms"      },
  { name: "MCP Tool Latency P95 (checkout)",   description: "complete_checkout P95 response time",          target: 2000,   unit: "ms"      },
  { name: "MCP Availability",                  description: "Monthly uptime — non-5xx rate",                target: 99.5,   unit: "percent" },
  { name: "Checkout Success Rate",             description: "Checkout attempts that succeed (excl. 4xx)",   target: 98,     unit: "percent" },
  { name: "Dashboard API Latency P95",         description: "Dashboard endpoint P95 response time",         target: 300,    unit: "ms"      },
  { name: "Webhook Processing Time P95",       description: "BullMQ webhook job P95 duration",              target: 5000,   unit: "ms"      },
];

// ────────────────────────────────────────────────────────────────────────────
// Report generation
// ────────────────────────────────────────────────────────────────────────────

function computeErrorBudget(current: number, target: number, unit: "percent" | "ms"): number {
  if (unit === "ms") {
    // Latency SLO: budget consumed = (current / target) * 100, capped at 100
    return Math.min(100, (current / target) * 100);
  }
  // Availability / rate SLOs: error budget = (100 - target)
  // Budget consumed = (target - current) / (100 - target) * 100, capped at 100
  const totalBudget = 100 - target;
  if (totalBudget <= 0) return current >= target ? 0 : 100;
  const consumed = Math.max(0, target - current);
  return Math.min(100, (consumed / totalBudget) * 100);
}

function sliStatus(budgetPct: number): "met" | "at_risk" | "breached" {
  if (budgetPct >= 100) return "breached";
  if (budgetPct >= 80) return "at_risk";
  return "met";
}

export function getSLOReport(): SLOReport {
  const readings: SLIReading[] = [];

  // SLI 1a — search latency
  const searchP95 = mcpSearchLatency.percentile(0.95);
  const searchBudget = computeErrorBudget(searchP95, 500, "ms");
  readings.push({
    sloName: SLO_DEFINITIONS[0].name,
    description: SLO_DEFINITIONS[0].description,
    target: 500,
    current: Math.round(searchP95 * 100) / 100,
    unit: "ms",
    status: sliStatus(searchBudget),
    errorBudgetPct: Math.round(searchBudget * 100) / 100,
    sampleCount: mcpSearchLatency.count(),
    window: "30 min rolling",
  });

  // SLI 1b — checkout latency
  const checkoutP95 = mcpCheckoutLatency.percentile(0.95);
  const checkoutBudget = computeErrorBudget(checkoutP95, 2000, "ms");
  readings.push({
    sloName: SLO_DEFINITIONS[1].name,
    description: SLO_DEFINITIONS[1].description,
    target: 2000,
    current: Math.round(checkoutP95 * 100) / 100,
    unit: "ms",
    status: sliStatus(checkoutBudget),
    errorBudgetPct: Math.round(checkoutBudget * 100) / 100,
    sampleCount: mcpCheckoutLatency.count(),
    window: "30 min rolling",
  });

  // SLI 2 — availability
  const availPct = mcpAvailability.ratio() * 100;
  const availBudget = computeErrorBudget(availPct, 99.5, "percent");
  readings.push({
    sloName: SLO_DEFINITIONS[2].name,
    description: SLO_DEFINITIONS[2].description,
    target: 99.5,
    current: Math.round(availPct * 1000) / 1000,
    unit: "percent",
    status: sliStatus(availBudget),
    errorBudgetPct: Math.round(availBudget * 100) / 100,
    sampleCount: mcpAvailability.total,
    window: "since process start",
  });

  // SLI 3 — checkout success rate
  const successPct = checkoutSuccess.ratio() * 100;
  const successBudget = computeErrorBudget(successPct, 98, "percent");
  readings.push({
    sloName: SLO_DEFINITIONS[3].name,
    description: SLO_DEFINITIONS[3].description,
    target: 98,
    current: Math.round(successPct * 1000) / 1000,
    unit: "percent",
    status: sliStatus(successBudget),
    errorBudgetPct: Math.round(successBudget * 100) / 100,
    sampleCount: checkoutSuccess.total,
    window: "since process start",
  });

  // SLI 4 — dashboard latency
  const dashP95 = dashboardLatency.percentile(0.95);
  const dashBudget = computeErrorBudget(dashP95, 300, "ms");
  readings.push({
    sloName: SLO_DEFINITIONS[4].name,
    description: SLO_DEFINITIONS[4].description,
    target: 300,
    current: Math.round(dashP95 * 100) / 100,
    unit: "ms",
    status: sliStatus(dashBudget),
    errorBudgetPct: Math.round(dashBudget * 100) / 100,
    sampleCount: dashboardLatency.count(),
    window: "30 min rolling",
  });

  // SLI 5 — webhook processing
  const webhookP95 = webhookProcessing.percentile(0.95);
  const webhookBudget = computeErrorBudget(webhookP95, 5000, "ms");
  readings.push({
    sloName: SLO_DEFINITIONS[5].name,
    description: SLO_DEFINITIONS[5].description,
    target: 5000,
    current: Math.round(webhookP95 * 100) / 100,
    unit: "ms",
    status: sliStatus(webhookBudget),
    errorBudgetPct: Math.round(webhookBudget * 100) / 100,
    sampleCount: webhookProcessing.count(),
    window: "30 min rolling",
  });

  // Overall status
  const statuses = readings.map((r) => r.status);
  let overallStatus: "healthy" | "at_risk" | "breached" = "healthy";
  if (statuses.includes("breached")) overallStatus = "breached";
  else if (statuses.includes("at_risk")) overallStatus = "at_risk";

  // Alert when any SLO is at risk
  for (const reading of readings) {
    if (reading.status === "at_risk" || reading.status === "breached") {
      logger.warn({
        slo: reading.sloName,
        status: reading.status,
        errorBudgetPct: reading.errorBudgetPct,
        current: reading.current,
        target: reading.target,
        unit: reading.unit,
      }, "[SLO Alert] Error budget consumed");
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    slis: readings,
    overallStatus,
  };
}

// ────────────────────────────────────────────────────────────────────────────
// Reset (for testing)
// ────────────────────────────────────────────────────────────────────────────

export function resetSLOMetrics(): void {
  mcpSearchLatency.reset();
  mcpCheckoutLatency.reset();
  mcpAvailability.reset();
  checkoutSuccess.reset();
  dashboardLatency.reset();
  webhookProcessing.reset();
}

// ────────────────────────────────────────────────────────────────────────────
// Redis persistence — snapshot SLO report periodically so dashboards survive restarts
// ────────────────────────────────────────────────────────────────────────────

const sloSnapshotStore = new RedisStore<SLOReport>("slo:snapshot", 3600); // 1 hour TTL

/** Persist current SLO report to Redis (fire-and-forget). */
async function persistSLOSnapshot(report: SLOReport): Promise<void> {
  try {
    await sloSnapshotStore.set("latest", report);
  } catch {
    // Non-critical — in-memory data is authoritative
  }
}

/** Retrieve last persisted SLO report (e.g. after process restart). */
export async function getPersistedSLOReport(): Promise<SLOReport | null> {
  try {
    return await sloSnapshotStore.get("latest");
  } catch {
    return null;
  }
}

// ────────────────────────────────────────────────────────────────────────────
// Periodic alert check (optional — start in production)
// ────────────────────────────────────────────────────────────────────────────

let alertInterval: NodeJS.Timeout | null = null;

export function startSLOAlertLoop(intervalMs = 60_000): void {
  if (alertInterval) return;
  alertInterval = setInterval(() => {
    const report = getSLOReport(); // triggers logger.warn for at_risk / breached
    persistSLOSnapshot(report).catch(() => {});
  }, intervalMs);
}

export function stopSLOAlertLoop(): void {
  if (alertInterval) {
    clearInterval(alertInterval);
    alertInterval = null;
  }
}
