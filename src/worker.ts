/**
 * BullMQ Worker Entry Point
 * ─────────────────────────────────────────────────────────
 * Runs BullMQ job processing in a separate process from the HTTP server.
 * This keeps the API server lightweight (HTTP + MCP only) while
 * background jobs (webhooks, analytics rollup, catalog reindex, SLO monitoring)
 * run in dedicated worker processes.
 *
 * Start: node dist/worker.js
 * Health: GET http://localhost:3001/health
 */

import "dotenv/config";
import http from "http";
import { logger } from "./utils/logger.js";
import { validateEnv } from "./lib/envValidator.js";
import { initializeTelemetry, shutdownTelemetry } from "./lib/telemetry.js";
import { initializeMetrics } from "./lib/metrics.js";
import { initServerAnalytics, serverAnalytics } from "./lib/analytics.js";
import { disconnectDatabase } from "./database/prismaClient.js";
import { closeRedisConnection } from "./cache/redisClient.js";

// ─── Configuration ──────────────────────────────────────────────────────────

const WORKER_PORT = parseInt(process.env.WORKER_PORT || "3001", 10);
const WORKER_ID = process.env.WORKER_ID || `worker-${process.pid}`;

// ─── BullMQ Worker State ────────────────────────────────────────────────────

interface WorkerState {
  isShuttingDown: boolean;
  activeJobs: number;
  processedJobs: number;
  failedJobs: number;
  startedAt: Date;
}

const state: WorkerState = {
  isShuttingDown: false,
  activeJobs: 0,
  processedJobs: 0,
  failedJobs: 0,
  startedAt: new Date(),
};

// ─── BullMQ Workers ────────────────────────────────────────────────────────

interface BullMQWorkerInstance {
  close(): Promise<void>;
  on(event: string, handler: (...args: unknown[]) => void): void;
}

async function createWorkers(): Promise<BullMQWorkerInstance[]> {
  const workers: BullMQWorkerInstance[] = [];

  try {
    const bullmq = await import("bullmq");
    const { Worker } = bullmq;

    const redisUrl = process.env.REDIS_URL || "redis://localhost:6379";
    const connectionUrl = new URL(redisUrl);
    const connection = {
      host: connectionUrl.hostname,
      port: parseInt(connectionUrl.port || "6379"),
      password: connectionUrl.password || undefined,
    };

    // ── Webhook Processing Worker ─────────────────────────────────────────
    const webhookWorker = new Worker(
      "webhooks",
      async (job) => {
        state.activeJobs++;
        try {
          const { processNextJob } = await import(
            "./services/webhookQueueService.js"
          );
          // Process the next pending webhook job using the queue service
          if (typeof processNextJob === "function") {
            await processNextJob();
          } else {
            logger.warn({ jobId: job.id }, "[Worker] No processNextJob handler found");
          }
          state.processedJobs++;
        } catch (err) {
          state.failedJobs++;
          throw err; // Let BullMQ handle retry
        } finally {
          state.activeJobs--;
        }
      },
      {
        connection,
        concurrency: 5,
        limiter: { max: 50, duration: 60_000 }, // Max 50 jobs per minute
      }
    );

    webhookWorker.on("completed", (job: unknown) => {
      const j = job as { id?: string };
      logger.debug({ jobId: j?.id, workerId: WORKER_ID }, "[Worker] Webhook job completed");
    });

    webhookWorker.on("failed", (job: unknown, err: unknown) => {
      const j = job as { id?: string; attemptsMade?: number };
      const e = err as Error;
      logger.error(
        { jobId: j?.id, attempts: j?.attemptsMade, error: e?.message, workerId: WORKER_ID },
        "[Worker] Webhook job failed"
      );
    });

    workers.push(webhookWorker as unknown as BullMQWorkerInstance);
    logger.info({ workerId: WORKER_ID }, "[Worker] Webhook worker started (concurrency: 5)");

    // ── Analytics Rollup Worker ───────────────────────────────────────────
    const analyticsWorker = new Worker(
      "analytics-rollup",
      async (job) => {
        state.activeJobs++;
        try {
          const { getFunnelSummary } = await import("./services/analyticsService.js");
          if (typeof getFunnelSummary === "function") {
            const { date, merchantDomain } = job.data as { date?: string; merchantDomain?: string };
            if (merchantDomain) {
              await getFunnelSummary(merchantDomain, date ? 1 : 30);
            }
          }
          state.processedJobs++;
        } catch (err) {
          state.failedJobs++;
          throw err;
        } finally {
          state.activeJobs--;
        }
      },
      { connection, concurrency: 1 }
    );

    workers.push(analyticsWorker as unknown as BullMQWorkerInstance);
    logger.info({ workerId: WORKER_ID }, "[Worker] Analytics rollup worker started");

    // ── Catalog Reindex Worker ────────────────────────────────────────────
    const catalogWorker = new Worker(
      "catalog-reindex",
      async (job) => {
        state.activeJobs++;
        try {
          const { createRedisCatalogProvider } = await import("./services/redisCatalogProvider.js");
          if (typeof createRedisCatalogProvider === "function") {
            const provider = createRedisCatalogProvider();
            const { shopDomain } = job.data as { shopDomain: string };
            await provider.fetchAllProducts(shopDomain);
          }
          state.processedJobs++;
        } catch (err) {
          state.failedJobs++;
          throw err;
        } finally {
          state.activeJobs--;
        }
      },
      { connection, concurrency: 2 }
    );

    workers.push(catalogWorker as unknown as BullMQWorkerInstance);
    logger.info({ workerId: WORKER_ID }, "[Worker] Catalog reindex worker started");

    return workers;
  } catch (err) {
    logger.error({ error: err }, "[Worker] Failed to initialize BullMQ workers");
    throw err;
  }
}

// ─── Health Check Server ────────────────────────────────────────────────────

const MEMORY_THRESHOLD_MB = parseInt(process.env.WORKER_MEMORY_LIMIT_MB || "450", 10);
const _QUEUE_BACKLOG_THRESHOLD = parseInt(process.env.WORKER_QUEUE_BACKLOG_THRESHOLD || "500", 10);

function createHealthServer(): http.Server {
  const server = http.createServer(async (req, res) => {
    if (req.url === "/health" && req.method === "GET") {
      const uptime = Math.round((Date.now() - state.startedAt.getTime()) / 1000);
      const mem = process.memoryUsage();
      const heapUsedMB = Math.round(mem.heapUsed / 1024 / 1024);
      const memoryHealthy = heapUsedMB < MEMORY_THRESHOLD_MB;

      // Detect stuck jobs (active for >5 min likely means a hang)
      const jobStuck = state.activeJobs > 0 && uptime > 300 && state.processedJobs === 0 && state.failedJobs === 0;

      const healthy = !state.isShuttingDown && memoryHealthy && !jobStuck;
      const status = state.isShuttingDown ? "shutting_down" : !memoryHealthy ? "memory_pressure" : jobStuck ? "jobs_stuck" : "ok";

      res.writeHead(healthy ? 200 : 503, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          status,
          workerId: WORKER_ID,
          uptime,
          activeJobs: state.activeJobs,
          processedJobs: state.processedJobs,
          failedJobs: state.failedJobs,
          heapUsedMB,
          memoryThresholdMB: MEMORY_THRESHOLD_MB,
        })
      );
    } else if (req.url === "/ready" && req.method === "GET") {
      const ready = !state.isShuttingDown;
      res.writeHead(ready ? 200 : 503, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ready }));
    } else {
      res.writeHead(404);
      res.end("Not Found");
    }
  });

  return server;
}

// ─── Graceful Shutdown ──────────────────────────────────────────────────────

async function gracefulShutdown(
  workers: BullMQWorkerInstance[],
  healthServer: http.Server
): Promise<void> {
  if (state.isShuttingDown) return;
  state.isShuttingDown = true;

  logger.info({ workerId: WORKER_ID }, "[Worker] Graceful shutdown initiated...");

  // Stop health server
  healthServer.close();

  // Close all BullMQ workers (waits for active jobs to finish)
  const closePromises = workers.map(async (w, i) => {
    try {
      await w.close();
      logger.info({ workerId: WORKER_ID, workerIndex: i }, "[Worker] Worker closed");
    } catch (err) {
      logger.error({ error: err, workerIndex: i }, "[Worker] Error closing worker");
    }
  });

  await Promise.allSettled(closePromises);

  // Flush analytics
  try {
    await serverAnalytics.shutdown();
  } catch {
    // Ignore
  }

  // Close DB and Redis
  await Promise.allSettled([disconnectDatabase(), closeRedisConnection()]);

  // Flush telemetry
  await shutdownTelemetry();

  logger.info(
    {
      workerId: WORKER_ID,
      processedJobs: state.processedJobs,
      failedJobs: state.failedJobs,
    },
    "[Worker] Shutdown complete"
  );

  process.exit(0);
}

// ─── Main ───────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  logger.info({ workerId: WORKER_ID, pid: process.pid }, "[Worker] Starting BullMQ worker process...");

  // Validate environment
  validateEnv();

  // Initialize observability
  initializeTelemetry();
  initializeMetrics();
  initServerAnalytics();

  // Create and start workers
  const workers = await createWorkers();

  // Start health check server
  const healthServer = createHealthServer();
  healthServer.listen(WORKER_PORT, () => {
    logger.info(
      { workerId: WORKER_ID, port: WORKER_PORT },
      "[Worker] Health check server listening"
    );
  });

  // Setup shutdown signals
  const shutdown = () => gracefulShutdown(workers, healthServer);
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);

  // Force exit after 60s
  process.on("SIGTERM", () => {
    setTimeout(() => {
      logger.error("[Worker] Forced shutdown after timeout");
      process.exit(1);
    }, 60_000).unref();
  });

  logger.info(
    {
      workerId: WORKER_ID,
      workerCount: workers.length,
      queues: ["webhooks", "analytics-rollup", "catalog-reindex"],
    },
    "[Worker] All workers ready and processing jobs"
  );
}

main().catch((err) => {
  logger.fatal({ error: err }, "[Worker] Fatal error during startup");
  process.exit(1);
});
