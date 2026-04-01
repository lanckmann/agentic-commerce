/**
 * Redis Operation Tracing Wrapper
 *
 * Provides OpenTelemetry instrumentation for Redis operations.
 * Wraps Redis commands with automatic span creation, timing, and error tracking.
 *
 * Usage:
 *   import { traceRedisOperation } from './lib/tracedRedis.js';
 *   import { getRedisClient } from './cache/redisClient.js';
 *
 *   const client = getRedisClient();
 *   const value = await traceRedisOperation('GET', key, () => client.get(key));
 *
 * Or use the enhanced client wrapper for automatic instrumentation:
 *   const client = getRedisClient();
 *   const traced = createTracedRedisClient(client);
 *   const value = await traced.get(key);
 */

import { getTracer, isTelemetryEnabled, recordException } from './telemetry.js';
import { logger } from '../utils/logger.js';

// ─── Type Definitions ───────────────────────────────────────────────────────

export interface TracedRedisOptions {
  /**
   * Include command arguments in span attributes.
   * Set to false to avoid logging sensitive data (e.g., passwords).
   * @default false
   */
  captureArguments?: boolean;

  /**
   * Include command result in span attributes.
   * Set to false for large results or sensitive data.
   * @default false
   */
  captureResult?: boolean;

  /**
   * Custom attributes to add to all Redis operation spans.
   */
  attributes?: Record<string, unknown>;
}

// ─── Redis Operation Tracing ────────────────────────────────────────────────

/**
 * Execute a Redis operation within an OpenTelemetry span.
 * Automatically handles timing, error tracking, and span lifecycle.
 *
 * @param command - Redis command name (GET, SET, HGET, etc.)
 * @param key - Redis key being operated on
 * @param operation - Async function that performs the Redis operation
 * @param options - Optional tracing configuration
 * @returns Result of the Redis operation
 *
 * @throws - Rethrows any error from the operation
 *
 * @example
 *   // Simple usage
 *   const value = await traceRedisOperation('GET', 'user:123', () =>
 *     client.get('user:123')
 *   );
 *
 *   // With arguments captured
 *   const value = await traceRedisOperation(
 *     'SET',
 *     'user:123',
 *     () => client.set('user:123', data, 'EX', 3600),
 *     { captureArguments: true }
 *   );
 */
export async function traceRedisOperation<T>(
  command: string,
  key: string,
  operation: () => Promise<T>,
  options?: TracedRedisOptions
): Promise<T> {
  // Skip tracing if telemetry is disabled
  if (!isTelemetryEnabled()) {
    return operation();
  }

  const tracer = getTracer();
  const startTime = Date.now();

  // Create span name
  const spanName = `redis.${command.toLowerCase()}`;

  // Build initial attributes
  const attributes: Record<string, unknown> = {
    'db.system': 'redis',
    'db.operation': command,
    'db.redis.key': key,
    ...options?.attributes,
  };

  // Create span
  const span = tracer.startSpan(spanName, { attributes });

  try {
    // Execute operation
    const result = await operation();

    // Record successful result
    const duration = Date.now() - startTime;
    span.setAttributes({
      'db.redis.duration_ms': duration,
      'db.redis.status': 'success',
    });

    // Optionally capture result
    if (options?.captureResult && result !== null && result !== undefined) {
      try {
        const resultStr = typeof result === 'string' ? result : JSON.stringify(result);
        if (resultStr.length < 500) {
          span.setAttributes({ 'db.redis.result': resultStr });
        } else {
          span.setAttributes({ 'db.redis.result_size': String(resultStr).length });
        }
      } catch {
        // Ignore serialization errors
      }
    }

    // Add event
    span.addEvent('redis.success', { command, key, duration_ms: duration });

    // Log slow operations
    if (duration > 100) {
      logger.warn({ command, key, duration_ms: duration }, 'Slow Redis operation');
      span.addEvent('slow_operation', { threshold_ms: 100, actual_ms: duration });
    }

    return result;
  } catch (err) {
    // Record error
    const duration = Date.now() - startTime;
    const error = err instanceof Error ? err : new Error(String(err));

    span.setAttributes({
      'db.redis.duration_ms': duration,
      'db.redis.status': 'error',
      'db.redis.error_type': error.name,
      'db.redis.error_message': error.message,
    });

    recordException(error, span);
    span.addEvent('redis.error', { command, key, error: error.message, duration_ms: duration });

    logger.error({
      command,
      key,
      error: error.message,
      duration_ms: duration,
    }, 'Redis operation failed');

    throw err;
  } finally {
    span.end();
  }
}

/**
 * Create a traced wrapper around a Redis client.
 * Automatically instruments all operations.
 *
 * @param client - ioredis client instance
 * @param options - Tracing options (applied to all operations)
 * @returns Wrapped client with automatic tracing
 *
 * @example
 *   const client = getRedisClient();
 *   const traced = createTracedRedisClient(client);
 *
 *   // All operations are now traced
 *   await traced.set('key', 'value');
 *   const value = await traced.get('key');
 *   await traced.hset('hash', 'field', 'value');
 */
export function createTracedRedisClient<T extends Record<string, unknown>>(
  client: T,
  options?: TracedRedisOptions
): T {
  // Skip wrapping if telemetry is disabled
  if (!isTelemetryEnabled()) {
    return client;
  }

  const tracedClient = new Proxy(client, {
    get(target, prop: string | symbol) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const value = (target as Record<string | symbol, unknown>)[prop] as any;

      // Only wrap function properties (methods)
      if (typeof value !== 'function') {
        return value;
      }

      // Skip internal/private methods
      if (typeof prop === 'string' && (prop.startsWith('_') || ['constructor', 'inspect'].includes(prop))) {
        return value;
      }

      // Return wrapped function
      return function (...args: unknown[]) {
        const command = String(prop).toUpperCase();

        // Extract key from arguments
        // Most Redis commands have the key as first argument
        const key = args[0] ? String(args[0]) : 'unknown';

        // Call original method within trace
        return traceRedisOperation(command, key, () => value.apply(target, args), options);
      };
    },
  });

  return tracedClient as T;
}

// ─── Batch Operation Tracing ────────────────────────────────────────────────

/**
 * Options for batch Redis operation tracing.
 */
export interface TracedBatchOptions extends TracedRedisOptions {
  /**
   * Maximum number of operations to execute in parallel.
   * @default 10
   */
  concurrency?: number;
}

/**
 * Execute multiple Redis operations with coordinated tracing.
 * Creates a parent span that tracks all operations.
 *
 * @param operations - Array of [command, key, asyncFn] tuples
 * @param options - Tracing options
 * @returns Array of results in same order as operations
 *
 * @example
 *   const results = await traceRedisBatch([
 *     ['GET', 'user:1', () => client.get('user:1')],
 *     ['GET', 'user:2', () => client.get('user:2')],
 *     ['HGET', 'config', 'setting1', () => client.hget('config', 'setting1')],
 *   ]);
 */
export async function traceRedisBatch(
  operations: Array<[command: string, key: string, fn: () => Promise<unknown>]>,
  options?: TracedBatchOptions
): Promise<unknown[]> {
  // Skip if telemetry is disabled
  if (!isTelemetryEnabled()) {
    return Promise.all(operations.map(([_, __, fn]) => fn()));
  }

  const tracer = getTracer();
  const concurrency = options?.concurrency || 10;

  // Create parent span for batch
  const parentSpan = tracer.startSpan('redis.batch', {
    attributes: {
      'db.system': 'redis',
      'db.batch_size': operations.length,
      'db.concurrency': concurrency,
      ...options?.attributes,
    },
  });

  try {
    const results: unknown[] = [];

    // Process with concurrency limit
    for (let i = 0; i < operations.length; i += concurrency) {
      const batch = operations.slice(i, i + concurrency);

      const batchResults = await Promise.all(
        batch.map(async ([command, key, fn]) => {
          return traceRedisOperation(command, key, fn, options);
        })
      );

      results.push(...batchResults);
    }

    parentSpan.setAttributes({
      'db.batch_status': 'success',
      'db.operations_completed': operations.length,
    });

    parentSpan.addEvent('redis.batch_complete', { operations: operations.length });

    return results;
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    parentSpan.setAttributes({
      'db.batch_status': 'error',
      'db.batch_error': error.message,
    });
    recordException(error, parentSpan);
    throw err;
  } finally {
    parentSpan.end();
  }
}

// ─── Connection Pool Tracing ────────────────────────────────────────────────

/**
 * Create a traced Redis connection pool health check.
 * Useful for monitoring connection pool status in traces.
 *
 * @param client - ioredis client instance
 * @returns Health check promise that resolves with connection stats
 *
 * @example
 *   const health = await traceRedisHealth(client);
 *   console.log(health.connected); // true|false
 *   console.log(health.latency_ms); // latency measurement
 */
export async function traceRedisHealth(
  client: { ping: () => Promise<unknown> }
): Promise<{
  connected: boolean;
  latency_ms: number;
  error?: string;
}> {
  if (!isTelemetryEnabled()) {
    try {
      const start = Date.now();
      await client.ping();
      return { connected: true, latency_ms: Date.now() - start };
    } catch (err) {
      return { connected: false, latency_ms: 0, error: String(err) };
    }
  }

  const tracer = getTracer();
  const span = tracer.startSpan('redis.health_check', {
    attributes: {
      'db.system': 'redis',
      'db.operation': 'PING',
    },
  });

  try {
    const start = Date.now();
    await client.ping();
    const latency = Date.now() - start;

    span.setAttributes({
      'redis.health_status': 'healthy',
      'redis.latency_ms': latency,
    });

    span.addEvent('redis.ping_success', { latency_ms: latency });

    return { connected: true, latency_ms: latency };
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));

    span.setAttributes({
      'redis.health_status': 'unhealthy',
      'redis.error': error.message,
    });

    recordException(error, span);
    span.addEvent('redis.ping_failed', { error: error.message });

    return { connected: false, latency_ms: 0, error: error.message };
  } finally {
    span.end();
  }
}

// ─── RedisStore Integration ─────────────────────────────────────────────────

/**
 * Wrapper for traced operation on RedisStore instances.
 * Use this to instrument RedisStore.get/set operations.
 *
 * @param operation - Name of operation (get, set, delete)
 * @param key - Store key
 * @param fn - Async function performing the store operation
 * @returns Result of operation
 *
 * @example
 *   import { redisStore } from './cache/redisClient.js';
 *   import { traceRedisStoreOperation } from './lib/tracedRedis.js';
 *
 *   const value = await traceRedisStoreOperation('get', 'user-data', () =>
 *     redisStore.get('user-data')
 *   );
 */
export async function traceRedisStoreOperation<T>(
  operation: 'get' | 'set' | 'delete' | 'exists' | 'getTTL' | 'setNX',
  key: string,
  fn: () => Promise<T>,
  storePrefix?: string
): Promise<T> {
  const command = `RedisStore.${operation}`;
  const fullKey = storePrefix ? `${storePrefix}:${key}` : key;

  return traceRedisOperation(command, fullKey, fn, {
    attributes: {
      'redis.store_operation': operation,
      'redis.store_key': key,
      ...(storePrefix ? { 'redis.store_prefix': storePrefix } : {}),
    },
  });
}
