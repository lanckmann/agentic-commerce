/**
 * Agentic Commerce Engine — Monitoring & Observability
 * ─────────────────────────────────────────────────────
 * Centralized monitoring module with:
 *  - Structured logging via Pino (production-grade JSON logger)
 *  - Error tracking (Sentry-ready)
 *  - Performance metrics (histograms, counters)
 *  - Health checks (liveness + readiness)
 *  - Uptime monitoring hooks
 *
 * Usage:
 *   import { logger, metrics, healthCheck } from './lib/monitoring';
 *   logger.info('Server started', { port: 3000 });
 *   metrics.increment('mcp.requests.total');
 *   metrics.histogram('mcp.response_time_ms', 42);
 */

import crypto from "crypto";
import type { Request, Response, NextFunction } from 'express';
import type { Server } from 'http';
import { logger } from "../utils/logger.js";

// Re-export the Pino logger for centralized monitoring exports
export { logger };


// ─── Metrics Collector ──────────────────────────────────────────────────────

interface MetricPoint {
  name: string;
  type: 'counter' | 'histogram' | 'gauge';
  value: number;
  timestamp: number;
  tags?: Record<string, string>;
}

class MetricsCollector {
  private counters: Map<string, number> = new Map();
  private gauges: Map<string, number> = new Map();
  private histograms: Map<string, number[]> = new Map();
  private buffer: MetricPoint[] = [];
  private flushInterval: NodeJS.Timeout | null = null;

  constructor() {
    // Auto-flush every 60 seconds in production
    if (process.env.NODE_ENV === 'production') {
      this.flushInterval = setInterval(() => this.flush(), 60_000);
    }
  }

  /** Increment a counter (e.g., total requests, errors) */
  increment(name: string, value = 1, tags?: Record<string, string>): void {
    const key = this.metricKey(name, tags);
    this.counters.set(key, (this.counters.get(key) || 0) + value);
    this.buffer.push({ name, type: 'counter', value, timestamp: Date.now(), tags });
  }

  /** Set a gauge value (e.g., active connections, queue depth) */
  gauge(name: string, value: number, tags?: Record<string, string>): void {
    const key = this.metricKey(name, tags);
    this.gauges.set(key, value);
    this.buffer.push({ name, type: 'gauge', value, timestamp: Date.now(), tags });
  }

  /** Record a histogram value (e.g., response time, payload size) */
  histogram(name: string, value: number, tags?: Record<string, string>): void {
    const key = this.metricKey(name, tags);
    if (!this.histograms.has(key)) this.histograms.set(key, []);
    this.histograms.get(key)!.push(value);
    this.buffer.push({ name, type: 'histogram', value, timestamp: Date.now(), tags });
  }

  /** Get current snapshot of all metrics */
  snapshot(): {
    counters: Record<string, number>;
    gauges: Record<string, number>;
    histograms: Record<string, { count: number; min: number; max: number; avg: number; p95: number; p99: number }>;
  } {
    const histogramStats: Record<string, { count: number; min: number; max: number; avg: number; p95: number; p99: number }> = {};

    for (const [key, values] of this.histograms) {
      if (values.length === 0) continue;
      const sorted = [...values].sort((a, b) => a - b);
      histogramStats[key] = {
        count: sorted.length,
        min: sorted[0],
        max: sorted[sorted.length - 1],
        avg: sorted.reduce((a, b) => a + b, 0) / sorted.length,
        p95: sorted[Math.floor(sorted.length * 0.95)],
        p99: sorted[Math.floor(sorted.length * 0.99)],
      };
    }

    return {
      counters: Object.fromEntries(this.counters),
      gauges: Object.fromEntries(this.gauges),
      histograms: histogramStats,
    };
  }

  /** Flush metrics buffer (for external metric services) */
  flush(): MetricPoint[] {
    const points = [...this.buffer];
    this.buffer = [];
    logger.debug({ count: points.length }, 'Metrics flushed');
    return points;
  }

  /** Reset all metrics (for testing) */
  reset(): void {
    this.counters.clear();
    this.gauges.clear();
    this.histograms.clear();
    this.buffer = [];
  }

  destroy(): void {
    if (this.flushInterval) {
      clearInterval(this.flushInterval);
      this.flushInterval = null;
    }
  }

  private metricKey(name: string, tags?: Record<string, string>): string {
    if (!tags) return name;
    const tagStr = Object.entries(tags).sort().map(([k, v]) => `${k}:${v}`).join(',');
    return `${name}{${tagStr}}`;
  }
}

export const metrics = new MetricsCollector();


// ─── Error Tracking (Sentry-ready) ──────────────────────────────────────────

interface ErrorContext {
  userId?: string;
  shopDomain?: string;
  action?: string;
  [key: string]: unknown;
}

class ErrorTracker {
  private sentryInitialized = false;

  /** Initialize Sentry (call once at app startup) */
  async init(): Promise<void> {
    const dsn = process.env.SENTRY_DSN;
    if (!dsn) {
      logger.info({}, 'Sentry DSN not configured — error tracking disabled');
      return;
    }

    try {
      // Dynamic import to avoid bundling Sentry when not used
      const Sentry = await import('@sentry/node' as string);
      Sentry.init({
        dsn,
        environment: process.env.NODE_ENV || 'development',
        release: `agentic-commerce@${process.env.APP_VERSION || '1.0.0'}`,
        tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
        beforeSend(event: { request?: { headers?: Record<string, string> } }) {
          // Scrub sensitive data
          if (event.request?.headers) {
            delete event.request.headers['authorization'];
            delete event.request.headers['cookie'];
            delete event.request.headers['x-shopify-hmac-sha256'];
          }
          return event;
        },
      });
      this.sentryInitialized = true;
      logger.info({}, 'Sentry error tracking initialized');
    } catch (err) {
      logger.warn({ error: String(err) }, 'Failed to initialize Sentry');
    }
  }

  /** Capture an error with context */
  captureException(error: Error, context?: ErrorContext): void {
    logger.error({ stack: error.stack, ...context }, error.message);
    metrics.increment('errors.total', 1, { type: error.name });

    if (this.sentryInitialized) {
      // @ts-expect-error - @sentry/node is an optional dependency
      import('@sentry/node').then((Sentry: { withScope: (callback: (scope: { setTag: (key: string, value: string) => void; setUser: (user: { id: string }) => void; setExtra: (key: string, value: unknown) => void }) => void) => void; captureException: (error: Error) => void }) => {
        Sentry.withScope((scope) => {
          if (context?.shopDomain) scope.setTag('shop', context.shopDomain);
          if (context?.action) scope.setTag('action', context.action);
          if (context?.userId) scope.setUser({ id: context.userId });
          Object.entries(context || {}).forEach(([k, v]) => scope.setExtra(k, v));
          Sentry.captureException(error);
        });
      }).catch(() => {
        // Sentry import failed, already logged to stderr
      });
    }
  }

  /** Capture a breadcrumb (for debugging trail) */
  addBreadcrumb(message: string, category: string, data?: Record<string, unknown>): void {
    if (this.sentryInitialized) {
      // @ts-expect-error - @sentry/node is an optional dependency
      import('@sentry/node').then((Sentry: { addBreadcrumb: (breadcrumb: { message: string; category: string; data?: Record<string, unknown>; level: string }) => void }) => {
        Sentry.addBreadcrumb({ message, category, data, level: 'info' });
      }).catch(() => {
        // ignore
      });
    }
  }
}

export const errorTracker = new ErrorTracker();


// ─── Health Check System ────────────────────────────────────────────────────

interface HealthComponent {
  name: string;
  check: () => Promise<{ status: 'healthy' | 'degraded' | 'unhealthy'; message?: string; latency_ms?: number }>;
}

class HealthChecker {
  private components: HealthComponent[] = [];

  /** Register a health check component */
  register(component: HealthComponent): void {
    this.components.push(component);
  }

  /** Run all health checks */
  async check(): Promise<{
    status: 'healthy' | 'degraded' | 'unhealthy';
    uptime_seconds: number;
    version: string;
    components: Record<string, { status: string; message?: string; latency_ms?: number }>;
    timestamp: string;
  }> {
    const results: Record<string, { status: string; message?: string; latency_ms?: number }> = {};
    let overallStatus: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';

    for (const component of this.components) {
      try {
        const start = Date.now();
        const result = await Promise.race([
          component.check(),
          new Promise<{ status: 'healthy' | 'degraded' | 'unhealthy'; message?: string; latency_ms?: number }>((resolve) =>
            setTimeout(() => resolve({ status: 'unhealthy', message: 'Health check timeout (5s)' }), 5000)
          ),
        ]);
        const latency = Date.now() - start;

        results[component.name] = { ...result, latency_ms: result.latency_ms ?? latency };

        if (result.status === 'unhealthy') overallStatus = 'unhealthy';
        else if (result.status === 'degraded' && overallStatus === 'healthy') overallStatus = 'degraded';
      } catch (err) {
        results[component.name] = { status: 'unhealthy', message: String(err) };
        overallStatus = 'unhealthy';
      }
    }

    return {
      status: overallStatus,
      uptime_seconds: Math.floor(process.uptime()),
      version: process.env.APP_VERSION || '1.0.0',
      components: results,
      timestamp: new Date().toISOString(),
    };
  }

  /** Liveness probe (is the process alive?) */
  liveness(): { status: 'ok'; uptime_seconds: number } {
    return { status: 'ok', uptime_seconds: Math.floor(process.uptime()) };
  }
}

export const healthChecker = new HealthChecker();


// ─── Built-in Health Check Components ───────────────────────────────────────

// Redis health check
healthChecker.register({
  name: 'redis',
  check: async () => {
    try {
      // @ts-expect-error - 'redis' package is optional, we use ioredis instead
      const { createClient } = await import('redis') as { createClient: (options: { url: string; socket: { connectTimeout: number } }) => { connect: () => Promise<void>; ping: () => Promise<string>; disconnect: () => Promise<void> } };
      const url = process.env.REDIS_URL || 'redis://localhost:6379';
      const client = createClient({ url, socket: { connectTimeout: 3000 } });
      await client.connect();
      const start = Date.now();
      await client.ping();
      const latency = Date.now() - start;
      await client.disconnect();
      return { status: 'healthy', message: 'Redis PONG', latency_ms: latency };
    } catch (err) {
      return { status: 'unhealthy', message: `Redis: ${String(err)}` };
    }
  },
});

// Memory health check
healthChecker.register({
  name: 'memory',
  check: async () => {
    const usage = process.memoryUsage();
    const heapUsedMB = Math.round(usage.heapUsed / 1024 / 1024);
    const heapTotalMB = Math.round(usage.heapTotal / 1024 / 1024);
    const ratio = usage.heapUsed / usage.heapTotal;

    if (ratio > 0.95) return { status: 'unhealthy', message: `Heap at ${Math.round(ratio * 100)}% (${heapUsedMB}/${heapTotalMB} MB)` };
    if (ratio > 0.80) return { status: 'degraded', message: `Heap at ${Math.round(ratio * 100)}% (${heapUsedMB}/${heapTotalMB} MB)` };
    return { status: 'healthy', message: `Heap: ${heapUsedMB}/${heapTotalMB} MB (${Math.round(ratio * 100)}%)` };
  },
});

// Event loop lag check
healthChecker.register({
  name: 'event_loop',
  check: async () => {
    return new Promise((resolve) => {
      const start = Date.now();
      setImmediate(() => {
        const lag = Date.now() - start;
        if (lag > 100) resolve({ status: 'unhealthy', message: `Event loop lag: ${lag}ms`, latency_ms: lag });
        else if (lag > 50) resolve({ status: 'degraded', message: `Event loop lag: ${lag}ms`, latency_ms: lag });
        else resolve({ status: 'healthy', message: `Event loop lag: ${lag}ms`, latency_ms: lag });
      });
    });
  },
});


// ─── Request Tracking Middleware ─────────────────────────────────────────────

/**
 * Express middleware for request-level monitoring.
 * Usage: app.use(requestMonitoring());
 */
export function requestMonitoring() {
  return (req: Request & { requestId?: string }, res: Response, next: NextFunction) => {
    const start = Date.now();
    const headerRequestId = req.headers['x-request-id'];
    const requestId = (Array.isArray(headerRequestId) ? headerRequestId[0] : headerRequestId) || crypto.randomUUID?.() || `req_${Date.now()}`;

    // Attach request ID
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    // Track active connections
    metrics.gauge('http.active_connections', 1);

    // On response finish
    res.on('finish', () => {
      const duration = Date.now() - start;
      const route = req.route?.path || req.path || 'unknown';
      const method = req.method;
      const status = res.statusCode;

      // Metrics
      metrics.increment('http.requests.total', 1, { method, route, status: String(status) });
      metrics.histogram('http.request_duration_ms', duration, { method, route });

      // Log
      const logData = { requestId, method, route, status, duration_ms: duration };
      if (status >= 500) {
        logger.error(logData, 'Request failed');
      } else if (status >= 400) {
        logger.warn(logData, 'Client error');
      } else if (duration > 1000) {
        logger.warn(logData, 'Slow request');
      } else {
        logger.debug(logData, 'Request completed');
      }
    });

    next();
  };
}


// ─── Graceful Shutdown ──────────────────────────────────────────────────────

export function setupGracefulShutdown(server: Server): void {
  const shutdown = async (signal: string) => {
    logger.info({ signal }, `Received ${signal}, starting graceful shutdown...`);

    // Stop accepting new connections
    server.close(() => {
      logger.info({}, 'HTTP server closed');
    });

    // Flush metrics
    const pending = metrics.flush();
    logger.info({ pending_points: pending.length }, 'Metrics flushed');

    // Cleanup
    metrics.destroy();

    // Give in-flight requests time to complete
    setTimeout(() => {
      logger.warn({}, 'Forcing shutdown after timeout');
      process.exit(1);
    }, 30_000);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  // Catch unhandled errors
  process.on('uncaughtException', (err) => {
    logger.fatal({ error: err.message, stack: err.stack }, 'Uncaught exception');
    errorTracker.captureException(err, { action: 'uncaughtException' });
    process.exit(1);
  });

  process.on('unhandledRejection', (reason) => {
    const err = reason instanceof Error ? reason : new Error(String(reason));
    logger.error({ error: err.message, stack: err.stack }, 'Unhandled rejection');
    errorTracker.captureException(err, { action: 'unhandledRejection' });
  });
}
