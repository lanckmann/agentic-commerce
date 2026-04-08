/**
 * Webhook Queue Service (Fallback Implementation)
 *
 * This is the fallback Redis-based queue implementation.
 * For production use, see `src/queue/webhookQueue.ts` which provides
 * BullMQ support with automatic failover to this service.
 *
 * Reliable Shopify webhook processing with:
 * - Redis-backed queue for persistence
 * - Automatic retries with exponential backoff
 * - Dead-letter queue for failed webhooks
 * - Deduplication via webhook ID
 * - Processing metrics
 */

import { RedisStore } from "../cache/redisClient.js";
import { recordWebhookProcessingTime } from "./sloService.js";

// ── Types ────────────────────────────────────────────────────────

export interface WebhookJob {
  id: string;
  topic: string;               // e.g. "orders/create", "products/update"
  shopDomain: string;
  payload: Record<string, unknown>;
  receivedAt: string;          // ISO timestamp
  attempts: number;
  maxAttempts: number;
  nextRetryAt?: string;        // ISO timestamp
  status: "pending" | "processing" | "completed" | "failed" | "dead";
  lastError?: string;
  completedAt?: string;
  processingTimeMs?: number;
}

export interface WebhookQueueConfig {
  maxAttempts: number;
  initialDelayMs: number;       // First retry delay
  maxDelayMs: number;           // Cap on exponential backoff
  backoffMultiplier: number;
  deadLetterAfter: number;      // Move to DLQ after this many failures
}

export interface WebhookQueueStats {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  dead: number;
  totalProcessed: number;
  avgProcessingTimeMs: number;
  recentErrors: Array<{ topic: string; error: string; timestamp: string }>;
}

export type WebhookHandler = (job: WebhookJob) => Promise<void>;

// ── Default Config ───────────────────────────────────────────────

const DEFAULT_CONFIG: WebhookQueueConfig = {
  maxAttempts: 5,
  initialDelayMs: 1_000,
  maxDelayMs: 300_000,     // 5 minutes
  backoffMultiplier: 2,
  deadLetterAfter: 5,
};

// ── Queue Limits ────────────────────────────────────────────────
const MAX_DLQ_SIZE = 1_000;       // FIFO eviction beyond this
const MAX_PENDING_QUEUE_SIZE = 10_000;
const HANDLER_TIMEOUT_MS = 30_000;  // 30 seconds per handler

// ── Stores ───────────────────────────────────────────────────────

// Job data: TTL = 7 days (retained for debugging)
const jobStore = new RedisStore<WebhookJob>("webhook:job", 86400 * 7);
// Queue lists: TTL = 24 hours (pending jobs should process within hours)
const queueStore = new RedisStore<string[]>("webhook:queue", 86400);
// Dead letter queue: TTL = 30 days (for manual review)
const dlqStore = new RedisStore<string[]>("webhook:dlq", 86400 * 30);
// Processed dedup: TTL = 24 hours
const processedStore = new RedisStore<boolean>("webhook:processed", 86400);
// Stats counters: TTL = 30 days
const statsCounterStore = new RedisStore<number>("webhook:counter", 86400 * 30);
// Error logs: TTL = 7 days
const errorLogStore = new RedisStore<Array<{ topic: string; error: string; timestamp: string }>>("webhook:errors", 86400 * 7);

// Handler registry
const handlers: Map<string, WebhookHandler> = new Map();

// ── Handler Registration ─────────────────────────────────────────

/** Register a handler for a webhook topic */
export function registerWebhookHandler(topic: string, handler: WebhookHandler): void {
  handlers.set(topic, handler);
}

/** Get all registered handler topics */
export function getRegisteredTopics(): string[] {
  return Array.from(handlers.keys());
}

// ── Queue Operations ─────────────────────────────────────────────

/**
 * Enqueue a webhook for processing.
 * Deduplicates by webhook ID (Shopify's X-Shopify-Webhook-Id).
 */
export async function enqueueWebhook(
  webhookId: string,
  topic: string,
  shopDomain: string,
  payload: Record<string, unknown>,
  config: Partial<WebhookQueueConfig> = {}
): Promise<{ queued: boolean; jobId: string; reason?: string }> {
  const mergedConfig = { ...DEFAULT_CONFIG, ...config };

  // Deduplication check
  const alreadyProcessed = await processedStore.get(webhookId);
  if (alreadyProcessed) {
    return { queued: false, jobId: webhookId, reason: "duplicate" };
  }

  // Check if already in queue
  const existing = await jobStore.get(webhookId);
  if (existing && existing.status !== "dead") {
    return { queued: false, jobId: webhookId, reason: "already_queued" };
  }

  const job: WebhookJob = {
    id: webhookId,
    topic,
    shopDomain,
    payload,
    receivedAt: new Date().toISOString(),
    attempts: 0,
    maxAttempts: mergedConfig.maxAttempts,
    status: "pending",
  };

  await jobStore.set(webhookId, job);

  // Add to pending queue (reject if backlog is too large)
  const queue = (await queueStore.get("pending")) || [];
  if (queue.length >= MAX_PENDING_QUEUE_SIZE) {
    await jobStore.delete(webhookId);
    return { queued: false, jobId: webhookId, reason: "queue_full" };
  }
  queue.push(webhookId);
  await queueStore.set("pending", queue);

  return { queued: true, jobId: webhookId };
}

/**
 * Process the next pending webhook job.
 * Returns the processed job or null if the queue is empty.
 */
export async function processNextJob(): Promise<WebhookJob | null> {
  const queue = (await queueStore.get("pending")) || [];
  if (queue.length === 0) return null;

  const jobId = queue.shift()!;
  await queueStore.set("pending", queue);

  const job = await jobStore.get(jobId);
  if (!job) return null;

  // Check if it's time to retry
  if (job.nextRetryAt && new Date(job.nextRetryAt).getTime() > Date.now()) {
    // Not ready yet — put back in queue
    queue.unshift(jobId);
    await queueStore.set("pending", queue);
    return null;
  }

  const handler = handlers.get(job.topic);
  if (!handler) {
    job.status = "failed";
    job.lastError = `No handler registered for topic: ${job.topic}`;
    await jobStore.set(jobId, job);
    await addError(job.topic, job.lastError);
    return job;
  }

  // Mark as processing
  job.status = "processing";
  job.attempts++;
  await jobStore.set(jobId, job);

  const startTime = Date.now();

  try {
    await Promise.race([
      handler(job),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Handler timed out after ${HANDLER_TIMEOUT_MS}ms`)), HANDLER_TIMEOUT_MS)
      ),
    ]);

    // Success
    job.status = "completed";
    job.completedAt = new Date().toISOString();
    job.processingTimeMs = Date.now() - startTime;
    await jobStore.set(jobId, job);

    // Mark as processed for deduplication
    await processedStore.set(jobId, true);

    // Update counters
    await incrementCounter("completed");
    await updateAvgProcessingTime(job.processingTimeMs);

    // SLI 5 — Record webhook processing time
    recordWebhookProcessingTime(job.processingTimeMs);

    return job;
  } catch (err: unknown) {
    job.lastError = err instanceof Error ? err.message : String(err);
    job.processingTimeMs = Date.now() - startTime;

    if (job.attempts >= job.maxAttempts) {
      // Move to dead-letter queue
      job.status = "dead";
      await jobStore.set(jobId, job);

      const dlq = (await dlqStore.get("items")) || [];
      dlq.push(jobId);
      // FIFO eviction: drop oldest entries when DLQ exceeds limit
      while (dlq.length > MAX_DLQ_SIZE) {
        const evictedId = dlq.shift()!;
        await jobStore.delete(evictedId);
      }
      await dlqStore.set("items", dlq);

      await incrementCounter("dead");
      await addError(job.topic, `DLQ: ${job.lastError}`);
    } else {
      // Schedule retry with exponential backoff
      const delay = Math.min(
        DEFAULT_CONFIG.initialDelayMs * Math.pow(DEFAULT_CONFIG.backoffMultiplier, job.attempts - 1),
        DEFAULT_CONFIG.maxDelayMs
      );
      job.status = "pending";
      job.nextRetryAt = new Date(Date.now() + delay).toISOString();
      await jobStore.set(jobId, job);

      // Re-add to queue
      const pendingQueue = (await queueStore.get("pending")) || [];
      pendingQueue.push(jobId);
      await queueStore.set("pending", pendingQueue);

      await incrementCounter("retried");
      await addError(job.topic, `Retry ${job.attempts}/${job.maxAttempts}: ${job.lastError}`);
    }

    return job;
  }
}

/**
 * Process all pending jobs (batch processor).
 * Useful for cron-triggered processing.
 */
export async function processAllPending(maxJobs: number = 50): Promise<{
  processed: number;
  succeeded: number;
  failed: number;
}> {
  let processed = 0;
  let succeeded = 0;
  let failed = 0;

  while (processed < maxJobs) {
    const job = await processNextJob();
    if (!job) break;

    processed++;
    if (job.status === "completed") succeeded++;
    else failed++;
  }

  return { processed, succeeded, failed };
}

// ── Dead-Letter Queue ────────────────────────────────────────────

/** Get all jobs in the dead-letter queue */
export async function getDeadLetterQueue(): Promise<WebhookJob[]> {
  const dlqIds = (await dlqStore.get("items")) || [];
  const jobs: WebhookJob[] = [];

  for (const id of dlqIds) {
    const job = await jobStore.get(id);
    if (job) jobs.push(job);
  }

  return jobs;
}

/** Retry a dead-letter job (move back to pending queue) */
export async function retryDeadLetterJob(jobId: string): Promise<boolean> {
  const job = await jobStore.get(jobId);
  if (!job || job.status !== "dead") return false;

  job.status = "pending";
  job.attempts = 0;
  job.lastError = undefined;
  job.nextRetryAt = undefined;
  await jobStore.set(jobId, job);

  // Remove from DLQ
  const dlq = (await dlqStore.get("items")) || [];
  const filtered = dlq.filter((id) => id !== jobId);
  await dlqStore.set("items", filtered);

  // Add to pending queue
  const queue = (await queueStore.get("pending")) || [];
  queue.push(jobId);
  await queueStore.set("pending", queue);

  return true;
}

/** Purge all dead-letter jobs */
export async function purgeDeadLetterQueue(): Promise<number> {
  const dlq = (await dlqStore.get("items")) || [];
  const count = dlq.length;

  for (const id of dlq) {
    await jobStore.delete(id);
  }
  await dlqStore.set("items", []);

  return count;
}

// ── Stats ────────────────────────────────────────────────────────

/** Get webhook queue statistics */
export async function getWebhookQueueStats(): Promise<WebhookQueueStats> {
  const pendingQueue = (await queueStore.get("pending")) || [];
  const dlq = (await dlqStore.get("items")) || [];
  const completed = (await statsCounterStore.get("completed")) || 0;
  const dead = (await statsCounterStore.get("dead")) || 0;
  const retried = (await statsCounterStore.get("retried")) || 0;
  const avgTime = (await statsCounterStore.get("avgProcessingTimeMs")) || 0;
  const errors = (await errorLogStore.get("recent")) || [];

  return {
    pending: pendingQueue.length,
    processing: 0,
    completed,
    failed: retried,
    dead: dlq.length,
    totalProcessed: completed + dead,
    avgProcessingTimeMs: avgTime,
    recentErrors: errors.slice(-10),
  };
}

// ── Helpers ──────────────────────────────────────────────────────

async function incrementCounter(key: string): Promise<void> {
  const current = (await statsCounterStore.get(key)) || 0;
  await statsCounterStore.set(key, current + 1);
}

async function updateAvgProcessingTime(timeMs: number): Promise<void> {
  const completed = (await statsCounterStore.get("completed")) || 1;
  const currentAvg = (await statsCounterStore.get("avgProcessingTimeMs")) || 0;
  const newAvg = Math.round((currentAvg * (completed - 1) + timeMs) / completed);
  await statsCounterStore.set("avgProcessingTimeMs", newAvg);
}

async function addError(topic: string, error: string): Promise<void> {
  const errors = (await errorLogStore.get("recent")) || [];
  errors.push({ topic, error, timestamp: new Date().toISOString() });
  // Keep last 50 errors
  if (errors.length > 50) errors.splice(0, errors.length - 50);
  await errorLogStore.set("recent", errors);
}
