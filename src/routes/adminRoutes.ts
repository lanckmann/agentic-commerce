/**
 * Admin Routes Module
 * Handles admin-only routes (health, rate limiting, webhook queue, scheduled tasks, audit logs)
 */

import { Express, Request, Response } from "express";
import express from "express";

import { requireAdminAuth, validateShopParam } from "../middleware/merchantAuth.js";
import rateLimit from "express-rate-limit";
import { validate } from "../schemas/api.schemas.js";
import {
  HealthHistoryQuerySchema,
  WebhookProcessQuerySchema,
  AuditLogQuerySchema,
  CreateTaskSchema,
  UpdateTaskSchema,
  TaskIdParamSchema,
  JobIdParamSchema,
  ProcessExportSchema,
  ExportIdParamSchema,
} from "../schemas/api.schemas.js";
import {
  getSystemHealth,
  getLivenessCheck,
  getReadinessCheck,
  getHealthHistory,
} from "../services/healthCheckService.js";
import {
  getRateLimitStats,
  flushRateLimitStats,
} from "../services/rateLimitService.js";
import {
  getWebhookQueueStats,
  processAllPending,
  getDeadLetterQueue,
  retryDeadLetterJob,
  purgeDeadLetterQueue,
} from "../services/webhookQueueService.js";
import {
  listScheduledTasks,
  getScheduledTask,
  createScheduledTask,
  updateScheduledTask,
  deleteScheduledTask,
  executeTask,
  runDueTasks,
  getSchedulerStats,
} from "../services/scheduledTasksService.js";
import {
  queryAuditLogs,
  getAuditLogStats,
} from "../services/auditLogService.js";
import type { AuditAction, AuditSeverity } from "../services/auditLogService.js";
import {
  processExport,
} from "../services/exportService.js";
import { logger } from "../utils/logger.js";
import { getSLOReport } from "../services/sloService.js";
import { getRecommendationAnalytics } from "../services/recommendationAnalytics.js";
import {
  getABTestResults,
  getABTestConfig,
  setABTestConfig,
  resetABTest,
} from "../services/recommendationEngine.js";

// ─── Setup Admin Routes ──────────────────────────────────────────────

// Rate limiter for admin write endpoints (process, reset, create)
const adminWriteRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  message: { error: "Too many admin requests, please try again later" },
  standardHeaders: true,
  legacyHeaders: false,
});

export function setupAdminRoutes(app: Express): void {
  // ─── Recommendation Analytics API ─────────────────────────────────────

  app.get("/api/admin/analytics/recommendations", requireAdminAuth, async (_req: Request, res: Response) => {
    try {
      const days = parseInt((_req.query.days as string) || "30", 10);
      const clampedDays = Math.max(1, Math.min(days, 90));
      const report = await getRecommendationAnalytics(clampedDays);
      res.json(report);
    } catch (error) {
      logger.error({ error: String(error) }, "Failed to generate recommendation analytics");
      res.status(500).json({ error: "Failed to generate recommendation analytics" });
    }
  });

  // ─── A/B Testing API ───────────────────────────────────────────────────────

  /**
   * GET /api/admin/ab-results
   * Returns comprehensive A/B test results with statistical significance.
   */
  app.get("/api/admin/ab-results", requireAdminAuth, async (_req: Request, res: Response) => {
    try {
      const results = await getABTestResults();
      res.json(results);
    } catch (error) {
      logger.error({ error: String(error) }, "Failed to get A/B test results");
      res.status(500).json({ error: "Failed to get A/B test results" });
    }
  });

  /**
   * GET /api/admin/ab-config
   * Returns current A/B test configuration.
   */
  app.get("/api/admin/ab-config", requireAdminAuth, async (_req: Request, res: Response) => {
    try {
      const config = await getABTestConfig();
      res.json(config);
    } catch (error) {
      logger.error({ error: String(error) }, "Failed to get A/B test config");
      res.status(500).json({ error: "Failed to get A/B test config" });
    }
  });

  /**
   * PUT /api/admin/ab-config
   * Update A/B test configuration.
   * Body: { enabled?: boolean, treatmentPercentage?: number, autoStopThreshold?: number, minSamplesForAutoStop?: number }
   */
  app.put("/api/admin/ab-config", requireAdminAuth, express.json({ limit: "10kb" }), async (req: Request, res: Response) => {
    try {
      const { enabled, treatmentPercentage, autoStopThreshold, minSamplesForAutoStop } = req.body;
      
      const updates: Record<string, unknown> = {};
      if (typeof enabled === "boolean") updates.enabled = enabled;
      if (typeof treatmentPercentage === "number" && treatmentPercentage >= 0 && treatmentPercentage <= 100) {
        updates.treatmentPercentage = treatmentPercentage;
      }
      if (typeof autoStopThreshold === "number" && autoStopThreshold >= 0) {
        updates.autoStopThreshold = autoStopThreshold;
      }
      if (typeof minSamplesForAutoStop === "number" && minSamplesForAutoStop >= 10) {
        updates.minSamplesForAutoStop = minSamplesForAutoStop;
      }

      const config = await setABTestConfig(updates);
      res.json({ success: true, config });
    } catch (error) {
      logger.error({ error: String(error) }, "Failed to update A/B test config");
      res.status(500).json({ error: "Failed to update A/B test config" });
    }
  });

  /**
   * POST /api/admin/ab-reset
   * Reset A/B test statistics to start a fresh test.
   */
  app.post("/api/admin/ab-reset", requireAdminAuth, adminWriteRateLimiter, async (_req: Request, res: Response) => {
    try {
      await resetABTest();
      res.json({ success: true, message: "A/B test reset successfully" });
    } catch (error) {
      logger.error({ error: String(error) }, "Failed to reset A/B test");
      res.status(500).json({ error: "Failed to reset A/B test" });
    }
  });

  // ─── SLO Dashboard API ──────────────────────────────────────────────────

  app.get("/api/admin/slo", requireAdminAuth, (_req: Request, res: Response) => {
    try {
      const report = getSLOReport();
      const statusCode = report.overallStatus === "breached" ? 503 : 200;
      res.status(statusCode).json(report);
    } catch (error) {
      logger.error({ error: String(error) }, "Failed to generate SLO report");
      res.status(500).json({ error: "Failed to generate SLO report" });
    }
  });

  // ─── Health Check & Monitoring ─────────────────────────────────────────

  app.get("/api/health", requireAdminAuth, async (_req: Request, res: Response) => {
    try {
      const health = await getSystemHealth();
      const statusCode = health.status === "healthy" ? 200 : health.status === "degraded" ? 200 : 503;
      res.status(statusCode).json(health);
    } catch (_error) {
      res.status(503).json({ status: "unhealthy", error: "Health check failed" });
    }
  });

  app.get("/api/health/live", (_req: Request, res: Response) => {
    // Liveness is unauthenticated (used by load balancers)
    res.json(getLivenessCheck());
  });

  app.get("/api/health/ready", async (_req: Request, res: Response) => {
    // Readiness is unauthenticated (used by load balancers)
    const readiness = await getReadinessCheck();
    res.status(readiness.ready ? 200 : 503).json(readiness);
  });

  app.get("/api/health/history", requireAdminAuth, validate({ query: HealthHistoryQuerySchema }), async (req: Request, res: Response) => {
    const limit = parseInt(String(req.query?.limit || "50"), 10);
    const history = await getHealthHistory(limit);
    res.json({ history, count: history.length });
  });

  // ─── Rate Limiting API ──────────────────────────────────────────────────

  app.get("/api/rate-limit/stats", requireAdminAuth, async (_req: Request, res: Response) => {
    try {
      const stats = await getRateLimitStats();
      res.json(stats);
    } catch (_error) {
      res.status(500).json({ error: "Failed to get rate limit stats" });
    }
  });

  app.post("/api/rate-limit/flush", requireAdminAuth, async (_req: Request, res: Response) => {
    try {
      await flushRateLimitStats();
      res.json({ success: true, message: "Rate limit stats flushed" });
    } catch (_error) {
      res.status(500).json({ error: "Failed to flush stats" });
    }
  });

  // ─── Webhook Queue API ──────────────────────────────────────────────────

  app.get("/api/webhooks/queue/stats", requireAdminAuth, async (_req: Request, res: Response) => {
    try {
      const stats = await getWebhookQueueStats();
      res.json(stats);
    } catch (_error) {
      res.status(500).json({ error: "Failed to get webhook queue stats" });
    }
  });

  app.post("/api/webhooks/queue/process", requireAdminAuth, adminWriteRateLimiter, validate({ query: WebhookProcessQuerySchema }), async (req: Request, res: Response) => {
    try {
      const maxJobs = parseInt(String(req.query.max || "50"), 10);
      const result = await processAllPending(maxJobs);
      res.json(result);
    } catch (_error) {
      res.status(500).json({ error: "Failed to process webhook queue" });
    }
  });

  app.get("/api/webhooks/dlq", requireAdminAuth, async (_req: Request, res: Response) => {
    try {
      const jobs = await getDeadLetterQueue();
      res.json({ jobs, count: jobs.length });
    } catch (_error) {
      res.status(500).json({ error: "Failed to get dead-letter queue" });
    }
  });

  app.post("/api/webhooks/dlq/:jobId/retry", requireAdminAuth, adminWriteRateLimiter, validate({ params: JobIdParamSchema }), async (req: Request, res: Response) => {
    try {
      const jobId = req.params.jobId as string;
      const success = await retryDeadLetterJob(jobId);
      res.json({ success });
    } catch (_error) {
      res.status(500).json({ error: "Failed to retry DLQ job" });
    }
  });

  app.delete("/api/webhooks/dlq", requireAdminAuth, adminWriteRateLimiter, async (_req: Request, res: Response) => {
    try {
      const count = await purgeDeadLetterQueue();
      res.json({ success: true, purged: count });
    } catch (_error) {
      res.status(500).json({ error: "Failed to purge DLQ" });
    }
  });

  // ─── Scheduled Tasks API ────────────────────────────────────────────────

  app.get("/api/scheduler/tasks", requireAdminAuth, async (_req: Request, res: Response) => {
    try {
      const tasks = await listScheduledTasks();
      res.json({ tasks, count: tasks.length });
    } catch (_error) {
      res.status(500).json({ error: "Failed to list scheduled tasks" });
    }
  });

  app.get("/api/scheduler/tasks/:taskId", requireAdminAuth, validate({ params: TaskIdParamSchema }), async (req: Request, res: Response) => {
    try {
      const taskId = req.params.taskId as string;
      const task = await getScheduledTask(taskId);
      if (!task) { res.status(404).json({ error: "Task not found" }); return; }
      res.json(task);
    } catch (_error) {
      res.status(500).json({ error: "Failed to get task" });
    }
  });

  app.post("/api/scheduler/tasks", requireAdminAuth, adminWriteRateLimiter, express.json({ limit: "100kb" }), validate({ body: CreateTaskSchema }), async (req: Request, res: Response) => {
    try {
      const { id, name, description, cronExpression, handler, config } = req.body;
      const task = await createScheduledTask(id, name, description || "", cronExpression, handler, config);
      res.status(201).json(task);
    } catch (_error) {
      res.status(500).json({ error: "Failed to create task" });
    }
  });

  app.put("/api/scheduler/tasks/:taskId", requireAdminAuth, express.json({ limit: "100kb" }), validate({ params: TaskIdParamSchema, body: UpdateTaskSchema }), async (req: Request, res: Response) => {
    try {
      const taskId = req.params.taskId as string;
      const task = await updateScheduledTask(taskId, req.body);
      if (!task) { res.status(404).json({ error: "Task not found" }); return; }
      res.json(task);
    } catch (_error) {
      res.status(500).json({ error: "Failed to update task" });
    }
  });

  app.delete("/api/scheduler/tasks/:taskId", requireAdminAuth, validate({ params: TaskIdParamSchema }), async (req: Request, res: Response) => {
    try {
      const taskId = req.params.taskId as string;
      const success = await deleteScheduledTask(taskId);
      if (!success) { res.status(404).json({ error: "Task not found" }); return; }
      res.json({ success: true });
    } catch (_error) {
      res.status(500).json({ error: "Failed to delete task" });
    }
  });

  app.post("/api/scheduler/tasks/:taskId/run", requireAdminAuth, adminWriteRateLimiter, validate({ params: TaskIdParamSchema }), async (req: Request, res: Response) => {
    try {
      const taskId = req.params.taskId as string;
      const result = await executeTask(taskId);
      res.json(result);
    } catch (_error) {
      res.status(500).json({ error: "Failed to execute task" });
    }
  });

  app.post("/api/scheduler/run-due", requireAdminAuth, adminWriteRateLimiter, async (_req: Request, res: Response) => {
    try {
      const results = await runDueTasks();
      res.json({ results, count: results.length });
    } catch (_error) {
      res.status(500).json({ error: "Failed to run due tasks" });
    }
  });

  app.get("/api/scheduler/stats", requireAdminAuth, async (_req: Request, res: Response) => {
    try {
      const stats = await getSchedulerStats();
      res.json(stats);
    } catch (_error) {
      res.status(500).json({ error: "Failed to get scheduler stats" });
    }
  });

  // ─── Audit Log API ──────────────────────────────────────────────────────

  app.get("/api/audit-logs", requireAdminAuth, validate({ query: AuditLogQuerySchema }), async (req: Request, res: Response) => {
    try {
      const shop = req.query.shop as string | undefined;
      const action = req.query.action as AuditAction | undefined;
      const severity = req.query.severity as string | undefined;
      const limit = parseInt(String(req.query.limit || "50"), 10);
      const offset = parseInt(String(req.query.offset || "0"), 10);

      const logs = await queryAuditLogs({
        merchantDomain: shop,
        action,
        severity: severity as AuditSeverity | undefined,
        limit,
        offset,
      });
      res.json({ logs, count: logs.length });
    } catch (_error) {
      res.status(500).json({ error: "Failed to query audit logs" });
    }
  });

  app.get("/api/audit-logs/stats", requireAdminAuth, validateShopParam, async (req: Request, res: Response) => {
    try {
      const shop = req.query.shop as string | undefined;
      const stats = await getAuditLogStats(shop);
      res.json(stats);
    } catch (_error) {
      res.status(500).json({ error: "Failed to get audit log stats" });
    }
  });

  // ─── Export Processing API ──────────────────────────────────────────────

  app.post("/api/exports/:exportId/process", requireAdminAuth, express.json({ limit: "10mb" }), validate({ params: ExportIdParamSchema, body: ProcessExportSchema }), async (req: Request, res: Response) => {
    try {
      const exportId = req.params.exportId as string;
      const { data } = req.body;

      const exp = await processExport(exportId, data);
      res.json(exp);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Unknown error";
      res.status(500).json({ error: "Failed to process export", details: msg });
    }
  });
}
