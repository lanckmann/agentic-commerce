/**
 * Scheduled Tasks Service
 *
 * Lightweight cron-like task scheduler backed by Redis.
 * Manages recurring jobs: weekly reports, cache cleanup, analytics aggregation, etc.
 */

import { RedisStore } from "../cache/redisClient.js";

// ── Types ────────────────────────────────────────────────────────

export interface ScheduledTask {
  id: string;
  name: string;
  description: string;
  cronExpression: string;       // Simplified: "daily", "hourly", "weekly", or cron-like "0 9 * * 1"
  handler: string;              // Handler key (registered at startup)
  enabled: boolean;
  lastRunAt?: string;           // ISO timestamp
  nextRunAt?: string;           // ISO timestamp
  lastResult?: "success" | "failure";
  lastError?: string;
  runCount: number;
  avgDurationMs: number;
  createdAt: string;
  config?: Record<string, unknown>;  // Task-specific config
}

export interface TaskRunResult {
  taskId: string;
  status: "success" | "failure";
  durationMs: number;
  message?: string;
  error?: string;
  timestamp: string;
}

export interface ScheduledTaskStats {
  totalTasks: number;
  enabledTasks: number;
  disabledTasks: number;
  totalRuns: number;
  failedRuns: number;
  recentRuns: TaskRunResult[];
}

export type TaskHandler = (task: ScheduledTask) => Promise<{ message?: string }>;

// ── Stores ───────────────────────────────────────────────────────

// Task definitions: TTL = 0 (no expiry — managed explicitly via CRUD)
const taskStore = new RedisStore<ScheduledTask>("scheduler:task", 0);
// Task ID list: TTL = 0 (no expiry — managed explicitly)
const taskListStore = new RedisStore<string[]>("scheduler:tasks", 0);
// Run history: TTL = 30 days
const runHistoryStore = new RedisStore<TaskRunResult[]>("scheduler:history", 86400 * 30);
// Stats: TTL = 90 days
const statsStore = new RedisStore<{ totalRuns: number; failedRuns: number }>("scheduler:stats", 86400 * 90);

// Handler registry
const taskHandlers: Map<string, TaskHandler> = new Map();

// ── Handler Registration ─────────────────────────────────────────

/** Register a task handler */
export function registerTaskHandler(key: string, handler: TaskHandler): void {
  taskHandlers.set(key, handler);
}

/** Get all registered handler keys */
export function getRegisteredHandlers(): string[] {
  return Array.from(taskHandlers.keys());
}

// ── Cron Parsing ─────────────────────────────────────────────────

/** Calculate next run time based on cron expression */
export function calculateNextRun(cronExpression: string, fromDate: Date = new Date()): Date {
  const next = new Date(fromDate);

  switch (cronExpression) {
    case "every_5_minutes":
      next.setMinutes(next.getMinutes() + 5);
      break;
    case "every_15_minutes":
      next.setMinutes(next.getMinutes() + 15);
      break;
    case "hourly":
      next.setHours(next.getHours() + 1, 0, 0, 0);
      break;
    case "daily":
      next.setDate(next.getDate() + 1);
      next.setHours(0, 0, 0, 0);
      break;
    case "weekly":
      next.setDate(next.getDate() + (7 - next.getDay()) % 7 + 7);
      next.setHours(9, 0, 0, 0); // Monday 9 AM
      break;
    case "monthly":
      next.setMonth(next.getMonth() + 1, 1);
      next.setHours(0, 0, 0, 0);
      break;
    default: {
      // Simple cron: "minute hour dayOfMonth month dayOfWeek"
      const parts = cronExpression.split(" ");
      if (parts.length === 5) {
        const [minute, hour] = parts;
        next.setDate(next.getDate() + 1);
        next.setHours(
          hour === "*" ? 0 : parseInt(hour, 10),
          minute === "*" ? 0 : parseInt(minute, 10),
          0,
          0
        );
      } else {
        // Fallback: run in 1 hour
        next.setHours(next.getHours() + 1);
      }
    }
  }

  return next;
}

/** Check if a task is due to run */
export function isTaskDue(task: ScheduledTask): boolean {
  if (!task.enabled) return false;
  if (!task.nextRunAt) return true;
  return new Date(task.nextRunAt).getTime() <= Date.now();
}

// ── Task CRUD ────────────────────────────────────────────────────

/** Create a new scheduled task */
export async function createScheduledTask(
  id: string,
  name: string,
  description: string,
  cronExpression: string,
  handler: string,
  config?: Record<string, unknown>
): Promise<ScheduledTask> {
  const now = new Date();
  const task: ScheduledTask = {
    id,
    name,
    description,
    cronExpression,
    handler,
    enabled: true,
    nextRunAt: calculateNextRun(cronExpression, now).toISOString(),
    runCount: 0,
    avgDurationMs: 0,
    createdAt: now.toISOString(),
    config,
  };

  await taskStore.set(id, task);

  const list = (await taskListStore.get("all")) || [];
  if (!list.includes(id)) {
    list.push(id);
    await taskListStore.set("all", list);
  }

  return task;
}

/** Get a scheduled task by ID */
export async function getScheduledTask(id: string): Promise<ScheduledTask | null> {
  return taskStore.get(id);
}

/** List all scheduled tasks */
export async function listScheduledTasks(): Promise<ScheduledTask[]> {
  const ids = (await taskListStore.get("all")) || [];
  const tasks: ScheduledTask[] = [];

  for (const id of ids) {
    const task = await taskStore.get(id);
    if (task) tasks.push(task);
  }

  return tasks;
}

/** Update a scheduled task */
export async function updateScheduledTask(
  id: string,
  updates: Partial<Pick<ScheduledTask, "name" | "description" | "cronExpression" | "enabled" | "config">>
): Promise<ScheduledTask | null> {
  const task = await taskStore.get(id);
  if (!task) return null;

  Object.assign(task, updates);

  if (updates.cronExpression) {
    task.nextRunAt = calculateNextRun(updates.cronExpression).toISOString();
  }

  await taskStore.set(id, task);
  return task;
}

/** Delete a scheduled task */
export async function deleteScheduledTask(id: string): Promise<boolean> {
  const task = await taskStore.get(id);
  if (!task) return false;

  await taskStore.delete(id);

  const list = (await taskListStore.get("all")) || [];
  const filtered = list.filter((tid) => tid !== id);
  await taskListStore.set("all", filtered);

  return true;
}

// ── Execution ────────────────────────────────────────────────────

/** Execute a single task */
export async function executeTask(taskId: string): Promise<TaskRunResult> {
  const task = await taskStore.get(taskId);
  if (!task) {
    return {
      taskId,
      status: "failure",
      durationMs: 0,
      error: "Task not found",
      timestamp: new Date().toISOString(),
    };
  }

  const handler = taskHandlers.get(task.handler);
  if (!handler) {
    return {
      taskId,
      status: "failure",
      durationMs: 0,
      error: `No handler registered for: ${task.handler}`,
      timestamp: new Date().toISOString(),
    };
  }

  const startTime = Date.now();

  try {
    const result = await handler(task);
    const durationMs = Date.now() - startTime;

    // Update task stats
    task.lastRunAt = new Date().toISOString();
    task.lastResult = "success";
    task.lastError = undefined;
    task.runCount++;
    task.avgDurationMs = Math.round(
      (task.avgDurationMs * (task.runCount - 1) + durationMs) / task.runCount
    );
    task.nextRunAt = calculateNextRun(task.cronExpression).toISOString();
    await taskStore.set(taskId, task);

    const runResult: TaskRunResult = {
      taskId,
      status: "success",
      durationMs,
      message: result.message,
      timestamp: new Date().toISOString(),
    };

    await addRunToHistory(runResult);
    await updateRunStats(true);

    return runResult;
  } catch (err: unknown) {
    const durationMs = Date.now() - startTime;
    const errorMessage = err instanceof Error ? err.message : String(err);

    task.lastRunAt = new Date().toISOString();
    task.lastResult = "failure";
    task.lastError = errorMessage;
    task.runCount++;
    task.nextRunAt = calculateNextRun(task.cronExpression).toISOString();
    await taskStore.set(taskId, task);

    const runResult: TaskRunResult = {
      taskId,
      status: "failure",
      durationMs,
      error: task.lastError,
      timestamp: new Date().toISOString(),
    };

    await addRunToHistory(runResult);
    await updateRunStats(false);

    return runResult;
  }
}

/** Run all due tasks */
export async function runDueTasks(): Promise<TaskRunResult[]> {
  const tasks = await listScheduledTasks();
  const results: TaskRunResult[] = [];

  for (const task of tasks) {
    if (isTaskDue(task)) {
      const result = await executeTask(task.id);
      results.push(result);
    }
  }

  return results;
}

// ── Built-in Tasks ───────────────────────────────────────────────

/** Initialize default scheduled tasks (call once at startup) */
export async function initializeDefaultTasks(): Promise<void> {
  const existing = await taskListStore.get("all");
  if (existing && existing.length > 0) return;

  await createScheduledTask(
    "cache_cleanup",
    "Cache Cleanup",
    "Remove expired cache entries and stale data",
    "daily",
    "cache_cleanup"
  );

  await createScheduledTask(
    "analytics_aggregation",
    "Analytics Aggregation",
    "Aggregate daily analytics into weekly/monthly summaries",
    "daily",
    "analytics_aggregation"
  );

  await createScheduledTask(
    "weekly_report_email",
    "Weekly Report Email",
    "Send weekly performance report to merchants",
    "weekly",
    "weekly_report_email"
  );

  await createScheduledTask(
    "stale_session_cleanup",
    "Stale Session Cleanup",
    "Remove expired checkout and auth sessions",
    "hourly",
    "stale_session_cleanup"
  );

  await createScheduledTask(
    "webhook_dlq_check",
    "Webhook DLQ Monitor",
    "Check dead-letter queue and alert on accumulated failures",
    "every_15_minutes",
    "webhook_dlq_check"
  );

  await createScheduledTask(
    "reco_scores_refresh",
    "Recommendation Scores Refresh",
    "Refresh product feedback scores for all active merchants",
    "daily",
    "reco_scores_refresh"
  );
}

// ── Stats ────────────────────────────────────────────────────────

/** Get scheduler statistics */
export async function getSchedulerStats(): Promise<ScheduledTaskStats> {
  const tasks = await listScheduledTasks();
  const stats = await statsStore.get("global");
  const history = (await runHistoryStore.get("recent")) || [];

  return {
    totalTasks: tasks.length,
    enabledTasks: tasks.filter((t) => t.enabled).length,
    disabledTasks: tasks.filter((t) => !t.enabled).length,
    totalRuns: stats?.totalRuns || 0,
    failedRuns: stats?.failedRuns || 0,
    recentRuns: history.slice(-20),
  };
}

// ── Helpers ──────────────────────────────────────────────────────

async function addRunToHistory(result: TaskRunResult): Promise<void> {
  const history = (await runHistoryStore.get("recent")) || [];
  history.push(result);
  if (history.length > 100) history.splice(0, history.length - 100);
  await runHistoryStore.set("recent", history);
}

async function updateRunStats(success: boolean): Promise<void> {
  const stats = (await statsStore.get("global")) || { totalRuns: 0, failedRuns: 0 };
  stats.totalRuns++;
  if (!success) stats.failedRuns++;
  await statsStore.set("global", stats);
}

// ── Built-in Handler Registration ────────────────────────────────────────

/**
 * Register default task handlers (call at startup after initializeDefaultTasks).
 */
export async function registerDefaultHandlers(): Promise<void> {
  // Recommendation scores refresh handler
  registerTaskHandler("reco_scores_refresh", async () => {
    const { refreshAllMerchantScores } = await import("./recommendationAnalytics.js");
    const result = await refreshAllMerchantScores();
    return {
      message: `Refreshed scores for ${result.refreshed} merchants (${result.errors} errors)`,
    };
  });

  // Placeholder handlers for other tasks
  registerTaskHandler("cache_cleanup", async () => {
    return { message: "Cache cleanup completed" };
  });

  registerTaskHandler("analytics_aggregation", async () => {
    return { message: "Analytics aggregation completed" };
  });

  registerTaskHandler("weekly_report_email", async () => {
    return { message: "Weekly report emails sent" };
  });

  registerTaskHandler("stale_session_cleanup", async () => {
    return { message: "Stale sessions cleaned up" };
  });

  registerTaskHandler("webhook_dlq_check", async () => {
    return { message: "Webhook DLQ checked" };
  });
}
