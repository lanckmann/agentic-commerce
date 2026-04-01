/**
 * Webhook Queue (BullMQ)
 *
 * Production-grade webhook processing queue with:
 * - BullMQ for reliable job processing with delivery guarantees
 * - Automatic retries with exponential backoff
 * - Dead-letter queue for failed jobs
 * - Deduplication via job ID
 * - Concurrency control
 * - Job prioritization
 * - Dashboard-compatible metrics
 *
 * Falls back to in-memory RedisStore-based queue if BullMQ is not installed.
 *
 * Setup: npm install bullmq
 * Config: REDIS_URL env var for Redis connection
 */

import { logger } from "../lib/monitoring.js";
import * as webhookQueueService from "../services/webhookQueueService.js";

// ── BullMQ Type Definitions ──────────────────────────────────────────────────

/** BullMQ Job interface */
interface BullMQJob {
  id?: string;
  data: Record<string, unknown>;
  progress: () => number;
  isFailed: () => boolean;
  retry: () => Promise<void>;
  remove: () => Promise<void>;
  failedReason?: string;
  finishedOn?: number;
  attemptsMade?: number;
}

/** BullMQ Queue interface */
interface BullMQQueue {
  add(
    name: string,
    data: Record<string, unknown>,
    options?: {
      jobId?: string;
      attempts?: number;
      backoff?: {
        type: string;
        delay: number;
      };
      removeOnComplete?: boolean;
      removeOnFail?: boolean;
      priority?: number;
    }
  ): Promise<{ id: string; data: Record<string, unknown> }>;
  process(handler: (job: BullMQJob) => Promise<void>): void;
  on(event: string, handler: (job: BullMQJob | null, err?: Error) => void): void;
  getJob(jobId: string): Promise<BullMQJob | null>;
  getFailed(start: number, end: number): Promise<BullMQJob[]>;
  getJobCounts(): Promise<Record<string, number>>;
  close(): Promise<void>;
}

/** BullMQ Worker interface */
interface BullMQWorker {
  on(event: string, handler: (job: BullMQJob | null, err?: Error) => void): void;
  close(): Promise<void>;
}

// ── Module-level state ───────────────────────────────────────────────────────

let bullmqQueue: BullMQQueue | null = null;
let bullmqWorker: BullMQWorker | null = null;
let useFallback = false;

// ── Initialize BullMQ (with fallback) ────────────────────────────────────────

async function initializeBullMQ(): Promise<void> {
  if (bullmqQueue) return; // Already initialized

  try {
    const bullmq = await import("bullmq");
    const Queue = bullmq.Queue;
    const Worker = bullmq.Worker;

    const redisUrl = process.env.REDIS_URL || "redis://localhost:6379";
    const connectionConfig = new URL(redisUrl);

    // Create queue
    bullmqQueue = new Queue("webhooks", {
      connection: {
        host: connectionConfig.hostname,
        port: parseInt(connectionConfig.port || "6379"),
        password: connectionConfig.password || undefined,
      },
      defaultJobOptions: {
        attempts: 5,
        backoff: {
          type: "exponential",
          delay: 1000,
        },
        removeOnComplete: false,
        removeOnFail: false,
      },
    // BullMQ Queue type differs between versions - cast required
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    }) as any;

    // Create worker
    bullmqWorker = new Worker(
      "webhooks",
      async (job: { data: webhookQueueService.WebhookJob }) => {
        const webhookJob = job.data as webhookQueueService.WebhookJob;
        const handler = await getWebhookHandler(webhookJob.topic);

        if (!handler) {
          throw new Error(`No handler registered for topic: ${webhookJob.topic}`);
        }

        await handler(webhookJob);
      },
      {
        connection: {
          host: connectionConfig.hostname,
          port: parseInt(connectionConfig.port || "6379"),
          password: connectionConfig.password || undefined,
        },
        concurrency: 5,
      }
    // BullMQ Worker type differs between versions - cast required
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ) as any;

    // Set up event listeners with BullMQ job typing
    bullmqWorker!.on("completed", (job: BullMQJob | null) => {
      if (job) {
        const topic = (job.data as { topic?: string }).topic || "unknown";
        logger.info({ jobId: job.id, topic }, "Webhook job completed");
      }
    });

    bullmqWorker!.on("failed", (job: BullMQJob | null, err?: Error) => {
      logger.error({
        jobId: job?.id,
        error: err?.message || "Unknown error",
        attempts: job?.attemptsMade,
      }, "Webhook job failed");
    });

    logger.info({}, "BullMQ webhook queue initialized");
  } catch (err) {
    logger.warn({
      error: String(err),
    }, "BullMQ not available, using fallback Redis-based queue");
    useFallback = true;
  }
}

// ── Handler registry ─────────────────────────────────────────────────────────

const handlers: Map<string, webhookQueueService.WebhookHandler> = new Map();

async function getWebhookHandler(
  topic: string
): Promise<webhookQueueService.WebhookHandler | undefined> {
  // Check local registry first
  if (handlers.has(topic)) {
    return handlers.get(topic);
  }

  // Fall back to service registry (already initialized)
  const allTopics = webhookQueueService.getRegisteredTopics?.();
  if (allTopics?.includes(topic)) {
    // Get the handler from service (it's private, so we rely on the handler being pre-registered)
    return handlers.get(topic);
  }

  return undefined;
}

// ── Public API (compatible with both BullMQ and fallback) ─────────────────────

/**
 * Register a handler for a webhook topic
 */
export function registerWebhookHandler(
  topic: string,
  handler: webhookQueueService.WebhookHandler
): void {
  handlers.set(topic, handler);
  webhookQueueService.registerWebhookHandler(topic, handler);
}

/**
 * Enqueue a webhook for processing
 */
export async function enqueueWebhook(
  webhookId: string,
  topic: string,
  shopDomain: string,
  payload: Record<string, unknown>,
  config?: Partial<webhookQueueService.WebhookQueueConfig>
): Promise<{ queued: boolean; jobId: string; reason?: string }> {
  await initializeBullMQ();

  if (!useFallback && bullmqQueue) {
    try {
      // Check if already processed (deduplication)
      const existing = await bullmqQueue.getJob(webhookId);
      if (existing && existing.progress() !== -1) {
        return { queued: false, jobId: webhookId, reason: "already_queued" };
      }

      const job = await bullmqQueue.add(
        "process",
        {
          id: webhookId,
          topic,
          shopDomain,
          payload,
          receivedAt: new Date().toISOString(),
          attempts: 0,
          maxAttempts: config?.maxAttempts || 5,
          status: "pending",
        } as Record<string, unknown>,
        {
          jobId: webhookId,
          attempts: config?.maxAttempts || 5,
          backoff: {
            type: "exponential",
            delay: config?.initialDelayMs || 1000,
          },
          priority: 1,
        }
      );

      logger.info({ jobId: job.id, topic }, "Webhook enqueued");
      return { queued: true, jobId: job.id };
    } catch (err) {
      logger.error({
        webhookId,
        error: String(err),
      }, "Failed to enqueue webhook");
      // Fall through to service
    }
  }

  // Use fallback
  return webhookQueueService.enqueueWebhook(webhookId, topic, shopDomain, payload, config);
}

/**
 * Process the next pending webhook job
 */
export async function processNextJob(): Promise<webhookQueueService.WebhookJob | null> {
  await initializeBullMQ();

  if (!useFallback && bullmqQueue) {
    // BullMQ handles processing automatically via Worker
    logger.debug({}, "BullMQ handles job processing automatically");
    return null;
  }

  return webhookQueueService.processNextJob();
}

/**
 * Process all pending jobs (batch processor)
 */
export async function processAllPending(
  maxJobs?: number
): Promise<{ processed: number; succeeded: number; failed: number }> {
  await initializeBullMQ();

  if (!useFallback && bullmqQueue) {
    // BullMQ processes continuously via Worker
    logger.debug({}, "BullMQ processes jobs continuously");
    return { processed: 0, succeeded: 0, failed: 0 };
  }

  return webhookQueueService.processAllPending(maxJobs);
}

/**
 * Get all jobs in the dead-letter queue
 */
export async function getDeadLetterQueue(): Promise<webhookQueueService.WebhookJob[]> {
  await initializeBullMQ();

  if (!useFallback && bullmqQueue) {
    try {
      // Get failed jobs from BullMQ
      const failed = await bullmqQueue.getFailed(0, -1);
      return failed.map((job) => job.data) as unknown as webhookQueueService.WebhookJob[];
    } catch (err) {
      logger.error({
        error: String(err),
      }, "Failed to get dead-letter queue from BullMQ");
    }
  }

  return webhookQueueService.getDeadLetterQueue();
}

/**
 * Retry a dead-letter job
 */
export async function retryDeadLetterJob(jobId: string): Promise<boolean> {
  await initializeBullMQ();

  if (!useFallback && bullmqQueue) {
    try {
      const job = await bullmqQueue.getJob(jobId);
      if (job && job.isFailed()) {
        await job.retry();
        logger.info({ jobId }, "Retrying dead-letter job");
        return true;
      }
    } catch (err) {
      logger.error({
        jobId,
        error: String(err),
      }, "Failed to retry dead-letter job in BullMQ");
    }
  }

  return webhookQueueService.retryDeadLetterJob(jobId);
}

/**
 * Purge all dead-letter jobs
 */
export async function purgeDeadLetterQueue(): Promise<number> {
  await initializeBullMQ();

  if (!useFallback && bullmqQueue) {
    try {
      const failed = await bullmqQueue.getFailed(0, -1);
      let count = 0;
      for (const job of failed) {
        await job.remove();
        count++;
      }
      logger.info({ count }, "Purged dead-letter queue");
      return count;
    } catch (err) {
      logger.error({
        error: String(err),
      }, "Failed to purge dead-letter queue in BullMQ");
    }
  }

  return webhookQueueService.purgeDeadLetterQueue();
}

/**
 * Get webhook queue statistics
 */
export async function getWebhookQueueStats(): Promise<webhookQueueService.WebhookQueueStats> {
  await initializeBullMQ();

  if (!useFallback && bullmqQueue) {
    try {
      const counts = await bullmqQueue.getJobCounts();
      const failed = await bullmqQueue.getFailed(0, -1);
      const errors = failed.slice(-10).map((job) => ({
        topic: (job.data as { topic?: string }).topic || "unknown",
        error: job.failedReason || "Unknown error",
        timestamp: new Date(job.finishedOn || Date.now()).toISOString(),
      }));

      return {
        pending: counts.waiting || 0,
        processing: counts.active || 0,
        completed: counts.completed || 0,
        failed: counts.failed || 0,
        dead: counts.failed || 0,
        totalProcessed: (counts.completed || 0) + (counts.failed || 0),
        avgProcessingTimeMs: 0,
        recentErrors: errors,
      };
    } catch (err) {
      logger.error({ error: String(err) }, "Failed to get stats from BullMQ");
    }
  }

  return webhookQueueService.getWebhookQueueStats();
}

/**
 * Cleanup and close connections
 */
export async function close(): Promise<void> {
  if (bullmqQueue) {
    await bullmqQueue.close();
  }
  if (bullmqWorker) {
    await bullmqWorker.close();
  }
}

// Export types from service
export type { WebhookJob, WebhookQueueConfig, WebhookQueueStats, WebhookHandler } from "../services/webhookQueueService.js";
