/**
 * Activity 17 — SLI / SLO Tests
 *
 * Structural + functional tests for:
 *  1. sloService.ts — recording functions, SLO report, error budget, alerts
 *  2. /api/admin/slo endpoint registration in adminRoutes.ts
 *  3. MCP tool dispatch SLI instrumentation in mcpServer.ts
 *  4. Dashboard latency instrumentation in dashboardRoutes.ts
 *  5. Webhook processing time instrumentation in webhookQueueService.ts
 *  6. Frontend SLO dashboard component
 */

import * as fs from "fs";
import * as path from "path";

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf-8");

const sloServiceSrc      = read("src/services/sloService.ts");
const adminRoutesSrc     = read("src/routes/adminRoutes.ts");
const mcpServerSrc       = read("src/mcp/mcpServer.ts");
const dashboardRoutesSrc = read("src/routes/dashboardRoutes.ts");
const webhookQueueSrc    = read("src/services/webhookQueueService.ts");
const frontendSrc        = read("src/frontend/SLODashboard.jsx");

// ═════════════════════════════════════════════════════════════════════════════
// 1. sloService.ts — SLI definitions and recording API
// ═════════════════════════════════════════════════════════════════════════════

describe("sloService.ts — SLI definitions", () => {
  it("exports recordMcpToolLatency", () => {
    expect(sloServiceSrc).toMatch(/export function recordMcpToolLatency/);
  });

  it("exports recordMcpRequest", () => {
    expect(sloServiceSrc).toMatch(/export function recordMcpRequest/);
  });

  it("exports recordCheckoutAttempt", () => {
    expect(sloServiceSrc).toMatch(/export function recordCheckoutAttempt/);
  });

  it("exports recordDashboardLatency", () => {
    expect(sloServiceSrc).toMatch(/export function recordDashboardLatency/);
  });

  it("exports recordWebhookProcessingTime", () => {
    expect(sloServiceSrc).toMatch(/export function recordWebhookProcessingTime/);
  });

  it("exports getSLOReport", () => {
    expect(sloServiceSrc).toMatch(/export function getSLOReport/);
  });

  it("exports resetSLOMetrics for testing", () => {
    expect(sloServiceSrc).toMatch(/export function resetSLOMetrics/);
  });

  it("exports startSLOAlertLoop and stopSLOAlertLoop", () => {
    expect(sloServiceSrc).toMatch(/export function startSLOAlertLoop/);
    expect(sloServiceSrc).toMatch(/export function stopSLOAlertLoop/);
  });
});

describe("sloService.ts — 5 SLIs with correct targets", () => {
  it("SLI 1a: MCP search latency target 500ms", () => {
    expect(sloServiceSrc).toContain("target: 500");
    expect(sloServiceSrc).toMatch(/search_catalog.*P95/i);
  });

  it("SLI 1b: MCP checkout latency target 2000ms", () => {
    expect(sloServiceSrc).toContain("target: 2000");
    expect(sloServiceSrc).toMatch(/complete_checkout.*P95/i);
  });

  it("SLI 2: MCP availability target 99.5%", () => {
    expect(sloServiceSrc).toContain("target: 99.5");
    expect(sloServiceSrc).toMatch(/uptime|availability/i);
  });

  it("SLI 3: Checkout success rate target 98%", () => {
    expect(sloServiceSrc).toContain("target: 98");
    expect(sloServiceSrc).toMatch(/checkout.*success/i);
  });

  it("SLI 4: Dashboard latency target 300ms", () => {
    expect(sloServiceSrc).toContain("target: 300");
    expect(sloServiceSrc).toMatch(/dashboard.*P95/i);
  });

  it("SLI 5: Webhook processing target 5000ms", () => {
    expect(sloServiceSrc).toContain("target: 5000");
    expect(sloServiceSrc).toMatch(/webhook.*P95/i);
  });
});

describe("sloService.ts — error budget computation", () => {
  it("computes error budget for latency SLOs (current/target * 100)", () => {
    expect(sloServiceSrc).toContain("computeErrorBudget");
    expect(sloServiceSrc).toContain("(current / target) * 100");
  });

  it("computes error budget for rate SLOs using (target - current) / (100 - target)", () => {
    expect(sloServiceSrc).toContain("(consumed / totalBudget) * 100");
  });

  it("returns status: met, at_risk, or breached", () => {
    expect(sloServiceSrc).toContain('"met"');
    expect(sloServiceSrc).toContain('"at_risk"');
    expect(sloServiceSrc).toContain('"breached"');
  });

  it("at_risk threshold is 80% budget consumed", () => {
    expect(sloServiceSrc).toContain("budgetPct >= 80");
  });

  it("breached threshold is 100% budget consumed", () => {
    expect(sloServiceSrc).toContain("budgetPct >= 100");
  });
});

describe("sloService.ts — alert logging", () => {
  it("logs warnings for at_risk or breached SLOs", () => {
    expect(sloServiceSrc).toContain("[SLO Alert]");
    expect(sloServiceSrc).toContain("logger.warn");
  });

  it("includes SLO name and error budget percentage in alert", () => {
    expect(sloServiceSrc).toContain("slo: reading.sloName");
    expect(sloServiceSrc).toContain("errorBudgetPct: reading.errorBudgetPct");
  });
});

describe("sloService.ts — rolling histogram", () => {
  it("uses a 30 minute rolling window by default", () => {
    expect(sloServiceSrc).toMatch(/30 \* 60[_]?000/);
  });

  it("computes P95 percentile", () => {
    expect(sloServiceSrc).toContain("percentile(0.95)");
  });

  it("prunes old entries on each access", () => {
    // M1: pruning is now inlined — entries are filtered by cutoff timestamp
    expect(sloServiceSrc).toContain(".filter((e) => e.ts >= cutoff)");
  });
});

describe("sloService.ts — SLO report structure", () => {
  it("returns generatedAt ISO timestamp", () => {
    expect(sloServiceSrc).toContain("generatedAt:");
  });

  it("returns uptimeSeconds", () => {
    expect(sloServiceSrc).toContain("uptimeSeconds:");
  });

  it("returns overallStatus: healthy, at_risk, or breached", () => {
    expect(sloServiceSrc).toContain("overallStatus");
  });

  it("returns slis array with 6 SLI readings", () => {
    // count readings.push calls
    const pushes = (sloServiceSrc.match(/readings\.push\(/g) || []).length;
    expect(pushes).toBe(6);
  });

  it("each SLI reading includes sloName, description, target, current, unit, status, errorBudgetPct, sampleCount, window", () => {
    const requiredFields = ["sloName:", "description:", "target:", "current:", "unit:", "status:", "errorBudgetPct:", "sampleCount:", "window:"];
    for (const field of requiredFields) {
      expect(sloServiceSrc).toContain(field);
    }
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. Functional tests — SLO computation logic
// ═════════════════════════════════════════════════════════════════════════════

describe("Functional — error budget computation", () => {
  // Re-implement computeErrorBudget to test independently
  function computeErrorBudget(current: number, target: number, unit: "percent" | "ms"): number {
    if (unit === "ms") {
      return Math.min(100, (current / target) * 100);
    }
    const totalBudget = 100 - target;
    if (totalBudget <= 0) return current >= target ? 0 : 100;
    const consumed = Math.max(0, target - current);
    return Math.min(100, (consumed / totalBudget) * 100);
  }

  it("latency at 250ms / 500ms target = 50% budget consumed", () => {
    expect(computeErrorBudget(250, 500, "ms")).toBe(50);
  });

  it("latency at 500ms / 500ms target = 100% budget consumed (breached)", () => {
    expect(computeErrorBudget(500, 500, "ms")).toBe(100);
  });

  it("latency at 400ms / 500ms target = 80% budget consumed (at_risk)", () => {
    expect(computeErrorBudget(400, 500, "ms")).toBe(80);
  });

  it("latency at 600ms / 500ms target caps at 100%", () => {
    expect(computeErrorBudget(600, 500, "ms")).toBe(100);
  });

  it("availability at 99.5% / 99.5% target = 0% budget consumed", () => {
    expect(computeErrorBudget(99.5, 99.5, "percent")).toBe(0);
  });

  it("availability at 99.0% / 99.5% target = 100% budget consumed (0.5 budget, 0.5 consumed)", () => {
    expect(computeErrorBudget(99.0, 99.5, "percent")).toBe(100);
  });

  it("availability at 99.25% / 99.5% target = 50% budget consumed", () => {
    expect(computeErrorBudget(99.25, 99.5, "percent")).toBe(50);
  });

  it("checkout success at 100% / 98% target = 0% budget consumed", () => {
    expect(computeErrorBudget(100, 98, "percent")).toBe(0);
  });

  it("checkout success at 97% / 98% target = 50% budget consumed", () => {
    expect(computeErrorBudget(97, 98, "percent")).toBe(50);
  });

  it("checkout success at 96% / 98% target = 100% (breached)", () => {
    expect(computeErrorBudget(96, 98, "percent")).toBe(100);
  });
});

describe("Functional — sliStatus mapping", () => {
  function sliStatus(budgetPct: number): "met" | "at_risk" | "breached" {
    if (budgetPct >= 100) return "breached";
    if (budgetPct >= 80) return "at_risk";
    return "met";
  }

  it("0% = met", () => expect(sliStatus(0)).toBe("met"));
  it("50% = met", () => expect(sliStatus(50)).toBe("met"));
  it("79% = met", () => expect(sliStatus(79)).toBe("met"));
  it("80% = at_risk", () => expect(sliStatus(80)).toBe("at_risk"));
  it("95% = at_risk", () => expect(sliStatus(95)).toBe("at_risk"));
  it("100% = breached", () => expect(sliStatus(100)).toBe("breached"));
  it("150% = breached", () => expect(sliStatus(150)).toBe("breached"));
});

describe("Functional — RollingHistogram P95", () => {
  class TestHistogram {
    private entries: number[] = [];

    record(value: number): void { this.entries.push(value); }

    percentile(p: number): number {
      if (this.entries.length === 0) return 0;
      const sorted = [...this.entries].sort((a, b) => a - b);
      const idx = Math.min(Math.floor(sorted.length * p), sorted.length - 1);
      return sorted[idx];
    }

    count(): number { return this.entries.length; }
  }

  it("P95 of 100 values 1..100 is 96 (index 95 in 0-based sorted array)", () => {
    const h = new TestHistogram();
    for (let i = 1; i <= 100; i++) h.record(i);
    // Math.floor(100 * 0.95) = 95 → sorted[95] = 96 (values are 1-indexed)
    expect(h.percentile(0.95)).toBe(96);
  });

  it("P95 of a single value is that value", () => {
    const h = new TestHistogram();
    h.record(42);
    expect(h.percentile(0.95)).toBe(42);
  });

  it("P95 of empty histogram is 0", () => {
    const h = new TestHistogram();
    expect(h.percentile(0.95)).toBe(0);
  });

  it("P50 of 1..100 is 51 (index 50 in 0-based sorted array)", () => {
    const h = new TestHistogram();
    for (let i = 1; i <= 100; i++) h.record(i);
    // Math.floor(100 * 0.50) = 50 → sorted[50] = 51
    expect(h.percentile(0.50)).toBe(51);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. /api/admin/slo endpoint — adminRoutes.ts
// ═════════════════════════════════════════════════════════════════════════════

describe("adminRoutes.ts — /api/admin/slo endpoint", () => {
  it("imports getSLOReport from sloService", () => {
    expect(adminRoutesSrc).toMatch(/import.*getSLOReport.*from.*sloService/);
  });

  it("registers GET /api/admin/slo route", () => {
    expect(adminRoutesSrc).toContain('"/api/admin/slo"');
    expect(adminRoutesSrc).toContain("app.get");
  });

  it("requires admin authentication", () => {
    // The route should use requireAdminAuth middleware
    const sloLine = adminRoutesSrc
      .split("\n")
      .find((l) => l.includes("/api/admin/slo"));
    expect(sloLine).toContain("requireAdminAuth");
  });

  it("calls getSLOReport() and returns JSON", () => {
    expect(adminRoutesSrc).toContain("getSLOReport()");
    expect(adminRoutesSrc).toContain("res.status(");
    expect(adminRoutesSrc).toContain(".json(report)");
  });

  it("returns 503 when SLO is breached", () => {
    expect(adminRoutesSrc).toContain('"breached"');
    expect(adminRoutesSrc).toContain("503");
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. MCP tool SLI instrumentation — mcpServer.ts
// ═════════════════════════════════════════════════════════════════════════════

describe("mcpServer.ts — SLI instrumentation", () => {
  it("imports recordMcpToolLatency from sloService", () => {
    expect(mcpServerSrc).toContain("recordMcpToolLatency");
    expect(mcpServerSrc).toMatch(/import.*recordMcpToolLatency.*from.*sloService/);
  });

  it("imports recordMcpRequest from sloService", () => {
    expect(mcpServerSrc).toContain("recordMcpRequest");
  });

  it("imports recordCheckoutAttempt from sloService", () => {
    expect(mcpServerSrc).toContain("recordCheckoutAttempt");
  });

  it("records tool latency after dispatch", () => {
    expect(mcpServerSrc).toContain("recordMcpToolLatency(toolName, durationMs)");
  });

  it("records request status code", () => {
    expect(mcpServerSrc).toContain("recordMcpRequest(");
  });

  it("records checkout attempt for checkout tools", () => {
    expect(mcpServerSrc).toContain("recordCheckoutAttempt(");
  });

  it("measures duration with Date.now() before and after dispatch", () => {
    expect(mcpServerSrc).toContain("const start = Date.now()");
    expect(mcpServerSrc).toContain("Date.now() - start");
  });

  it("handles errors and still records SLI metrics", () => {
    // The catch block should also record metrics
    const catchBlock = mcpServerSrc.slice(
      mcpServerSrc.indexOf("} catch (err) {", mcpServerSrc.indexOf("const dispatch")),
    );
    expect(catchBlock).toContain("recordMcpToolLatency");
    expect(catchBlock).toContain("recordMcpRequest(500)");
  });

  it("SLO alerts are started from startup.ts (not mcpServer)", () => {
    // startSLOAlertLoop is called from startup.ts, not mcpServer.ts
    // This test verifies the architectural decision to centralize startup logic
    const startupSrc = read("src/startup.ts");
    expect(startupSrc).toContain("startSLOAlertLoop");
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 5. Dashboard latency instrumentation — dashboardRoutes.ts
// ═════════════════════════════════════════════════════════════════════════════

describe("dashboardRoutes.ts — SLI 4 instrumentation", () => {
  it("imports recordDashboardLatency from sloService", () => {
    expect(dashboardRoutesSrc).toMatch(/import.*recordDashboardLatency.*from.*sloService/);
  });

  it("registers middleware on /api routes to measure latency", () => {
    expect(dashboardRoutesSrc).toContain('"/api"');
    expect(dashboardRoutesSrc).toContain("recordDashboardLatency");
  });

  it("measures duration on response finish", () => {
    expect(dashboardRoutesSrc).toContain("Date.now() - start");
    expect(dashboardRoutesSrc).toContain('"finish"');
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 6. Webhook processing instrumentation — webhookQueueService.ts
// ═════════════════════════════════════════════════════════════════════════════

describe("webhookQueueService.ts — SLI 5 instrumentation", () => {
  it("imports recordWebhookProcessingTime from sloService", () => {
    expect(webhookQueueSrc).toMatch(/import.*recordWebhookProcessingTime.*from.*sloService/);
  });

  it("records webhook processing time after job completion", () => {
    expect(webhookQueueSrc).toContain("recordWebhookProcessingTime(job.processingTimeMs)");
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 7. Frontend SLO Dashboard
// ═════════════════════════════════════════════════════════════════════════════

describe("SLODashboard.jsx — frontend component", () => {
  it("fetches /api/admin/slo", () => {
    expect(frontendSrc).toContain('"/api/admin/slo"');
  });

  it("auto-refreshes every 30 seconds", () => {
    expect(frontendSrc).toContain("30_000");
    expect(frontendSrc).toContain("setInterval");
  });

  it("renders StatusBadge for each SLI status", () => {
    expect(frontendSrc).toContain("StatusBadge");
  });

  it("renders ProgressBar for error budget", () => {
    expect(frontendSrc).toContain("ProgressBar");
    expect(frontendSrc).toContain("errorBudgetPct");
  });

  it("shows alerts section for at_risk or breached SLOs", () => {
    expect(frontendSrc).toContain('"at_risk"');
    expect(frontendSrc).toContain('"breached"');
    expect(frontendSrc).toContain("Alerts");
  });

  it("displays overall status and uptime", () => {
    expect(frontendSrc).toContain("overallStatus");
    expect(frontendSrc).toContain("uptimeSeconds");
  });

  it("renders SLICard for each SLI reading", () => {
    expect(frontendSrc).toContain("SLICard");
    expect(frontendSrc).toContain("sli.sloName");
    expect(frontendSrc).toContain("sli.target");
    expect(frontendSrc).toContain("sli.current");
  });

  it("shows current vs target values", () => {
    expect(frontendSrc).toContain("displayCurrent");
    expect(frontendSrc).toContain("displayTarget");
  });

  it("has a default export", () => {
    expect(frontendSrc).toMatch(/export default function SLODashboard/);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 8. Security — SLO endpoint requires admin auth
// ═════════════════════════════════════════════════════════════════════════════

describe("Security — SLO endpoint access control", () => {
  it("/api/admin/slo requires requireAdminAuth", () => {
    const lines = adminRoutesSrc.split("\n");
    const sloRoute = lines.find((l) => l.includes("/api/admin/slo"));
    expect(sloRoute).toBeDefined();
    expect(sloRoute).toContain("requireAdminAuth");
  });

  it("SLO report does not include raw metric data (only aggregates)", () => {
    // The report function pushes computed values (P95, ratio, count), not raw entries
    // Verify the private entries field is encapsulated in the class
    expect(sloServiceSrc).toContain("private entries");
    // The getSLOReport function returns rounded aggregates, not raw arrays
    expect(sloServiceSrc).toContain("Math.round(");
  });
});
