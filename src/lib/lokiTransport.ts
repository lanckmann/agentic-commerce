/**
 * Pino Transport for Grafana Loki
 *
 * Sends structured logs to Grafana Loki for centralized log aggregation.
 * Integrates with OpenTelemetry for trace-log correlation.
 *
 * Environment variables:
 *   LOKI_ENABLED=true              - Enable Loki transport
 *   LOKI_HOST                      - Loki push endpoint
 *   LOKI_USERNAME                  - Loki user ID (Grafana Cloud)
 *   LOKI_PASSWORD                  - Loki API key
 *   LOKI_BATCH_SIZE=100            - Logs per batch
 *   LOKI_BATCH_INTERVAL_MS=1000    - Batch interval
 *   LOKI_LABELS={}                 - Additional static labels (JSON)
 *
 * Usage:
 *   // In logger.ts, add Loki transport:
 *   import { createLokiTransport } from './lib/lokiTransport.js';
 *
 *   const transports = pino.transport({
 *     targets: [
 *       { target: 'pino/file', options: { destination: 1 } },
 *       createLokiTransport(),
 *     ],
 *   });
 */

import { logger } from '../utils/logger.js';

// ─── Type Definitions ───────────────────────────────────────────────────────

interface LokiStream {
  stream: Record<string, string>;
  values: Array<[string, string]>;
}

interface LokiPushRequest {
  streams: LokiStream[];
}

interface LogEntry {
  level: number;
  time: number;
  msg?: string;
  traceId?: string;
  spanId?: string;
  service?: string;
  [key: string]: unknown;
}

// ─── Configuration ──────────────────────────────────────────────────────────

interface LokiConfig {
  enabled: boolean;
  host: string;
  username: string;
  password: string;
  batchSize: number;
  batchIntervalMs: number;
  labels: Record<string, string>;
  serviceName: string;
}

function getConfig(): LokiConfig {
  const labelsStr = process.env.LOKI_LABELS || '{}';
  let labels: Record<string, string> = {};
  try {
    labels = JSON.parse(labelsStr);
  } catch {
    // Invalid JSON, use empty object
  }

  return {
    enabled: process.env.LOKI_ENABLED === 'true',
    host: process.env.LOKI_HOST || '',
    username: process.env.LOKI_USERNAME || '',
    password: process.env.LOKI_PASSWORD || '',
    batchSize: parseInt(process.env.LOKI_BATCH_SIZE || '100', 10),
    batchIntervalMs: parseInt(process.env.LOKI_BATCH_INTERVAL_MS || '1000', 10),
    labels,
    serviceName: process.env.OTEL_SERVICE_NAME || 'agentic-commerce',
  };
}

// ─── Level Mapping ──────────────────────────────────────────────────────────

const LEVEL_NAMES: Record<number, string> = {
  10: 'trace',
  20: 'debug',
  30: 'info',
  40: 'warn',
  50: 'error',
  60: 'fatal',
};

function getLevelName(level: number): string {
  return LEVEL_NAMES[level] || 'info';
}

// ─── Loki Client ────────────────────────────────────────────────────────────

class LokiClient {
  private config: LokiConfig;
  private buffer: LogEntry[] = [];
  private flushTimer: NodeJS.Timeout | null = null;
  private isShuttingDown = false;

  constructor(config: LokiConfig) {
    this.config = config;
    this.startFlushTimer();

    // Graceful shutdown
    process.on('SIGTERM', () => this.shutdown());
    process.on('SIGINT', () => this.shutdown());
  }

  private startFlushTimer(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
    }
    this.flushTimer = setInterval(() => {
      this.flush().catch(() => {});
    }, this.config.batchIntervalMs);
  }

  async push(entry: LogEntry): Promise<void> {
    if (this.isShuttingDown) return;

    this.buffer.push(entry);

    if (this.buffer.length >= this.config.batchSize) {
      await this.flush();
    }
  }

  async flush(): Promise<void> {
    if (this.buffer.length === 0) return;

    const entries = this.buffer.splice(0, this.buffer.length);
    const streams = this.buildStreams(entries);

    try {
      await this.sendToLoki({ streams });
    } catch (err) {
      // Re-add failed entries to buffer (limited to avoid memory issues)
      if (this.buffer.length < this.config.batchSize * 3) {
        this.buffer.unshift(...entries);
      }
      // Log locally but don't throw to avoid breaking the app
      console.error('[Loki] Failed to send logs:', err);
    }
  }

  private buildStreams(entries: LogEntry[]): LokiStream[] {
    // Group entries by labels
    const grouped = new Map<string, Array<[string, string]>>();

    for (const entry of entries) {
      const labels = this.buildLabels(entry);
      const labelKey = JSON.stringify(labels);

      if (!grouped.has(labelKey)) {
        grouped.set(labelKey, []);
      }

      // Loki expects [timestamp_ns, log_line]
      const timestamp = String(entry.time * 1_000_000); // Convert ms to ns
      const logLine = this.formatLogLine(entry);

      grouped.get(labelKey)!.push([timestamp, logLine]);
    }

    // Convert to Loki streams
    const streams: LokiStream[] = [];
    for (const [labelKey, values] of grouped.entries()) {
      streams.push({
        stream: JSON.parse(labelKey),
        values,
      });
    }

    return streams;
  }

  private buildLabels(entry: LogEntry): Record<string, string> {
    const labels: Record<string, string> = {
      service: this.config.serviceName,
      level: getLevelName(entry.level),
      env: process.env.NODE_ENV || 'development',
      ...this.config.labels,
    };

    // Add trace context for correlation
    if (entry.traceId) {
      labels.traceId = entry.traceId;
    }

    return labels;
  }

  private formatLogLine(entry: LogEntry): string {
    // Create a clean log object without labels (they're in stream)
    const { level, time, service: _service, env: _env, ...rest } = entry;
    
    return JSON.stringify({
      timestamp: new Date(time).toISOString(),
      level: getLevelName(level),
      ...rest,
    });
  }

  private async sendToLoki(payload: LokiPushRequest): Promise<void> {
    const url = `${this.config.host}/loki/api/v1/push`;
    
    const auth = Buffer.from(
      `${this.config.username}:${this.config.password}`
    ).toString('base64');

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${auth}`,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Loki push failed: ${response.status} ${text}`);
    }
  }

  async shutdown(): Promise<void> {
    this.isShuttingDown = true;
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    await this.flush();
  }
}

// ─── Singleton Instance ─────────────────────────────────────────────────────

let lokiClient: LokiClient | null = null;

/**
 * Initialize Loki transport.
 * Call this during application startup.
 */
export async function initializeLokiTransport(): Promise<void> {
  const config = getConfig();

  if (!config.enabled) {
    logger.debug({}, 'Loki transport disabled (LOKI_ENABLED not set)');
    return;
  }

  if (!config.host || !config.username || !config.password) {
    logger.warn({
      hasHost: !!config.host,
      hasUsername: !!config.username,
      hasPassword: !!config.password,
    }, 'Loki transport enabled but missing credentials');
    return;
  }

  lokiClient = new LokiClient(config);

  logger.info({
    host: config.host,
    batchSize: config.batchSize,
    batchIntervalMs: config.batchIntervalMs,
  }, 'Loki transport initialized');
}

/**
 * Send a log entry to Loki.
 * Use this to manually send logs if not using pino-loki.
 */
export async function sendToLoki(entry: LogEntry): Promise<void> {
  if (lokiClient) {
    await lokiClient.push(entry);
  }
}

/**
 * Create a Pino destination that sends logs to Loki.
 * Returns a writable stream for Pino.
 */
export function createLokiDestination(): NodeJS.WritableStream | null {
  const config = getConfig();

  if (!config.enabled || !config.host) {
    return null;
  }

  // Use pino-loki if available
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pinoLoki = require('pino-loki');
    
    return pinoLoki({
      host: config.host,
      basicAuth: {
        username: config.username,
        password: config.password,
      },
      batching: true,
      interval: config.batchIntervalMs / 1000,
      labels: {
        service: config.serviceName,
        env: process.env.NODE_ENV || 'development',
        ...config.labels,
      },
      propsToLabels: ['level', 'traceId'],
    });
  } catch {
    // pino-loki not installed, return null
    return null;
  }
}

/**
 * Get Pino transport configuration for Loki.
 * Use with pino.transport() for multistream setup.
 */
export function getLokiTransportConfig(): object | null {
  const config = getConfig();

  if (!config.enabled || !config.host) {
    return null;
  }

  return {
    target: 'pino-loki',
    options: {
      host: config.host,
      basicAuth: {
        username: config.username,
        password: config.password,
      },
      batching: true,
      interval: config.batchIntervalMs / 1000,
      labels: {
        service: config.serviceName,
        env: process.env.NODE_ENV || 'development',
        ...config.labels,
      },
      propsToLabels: ['level', 'traceId'],
    },
  };
}

/**
 * Check if Loki transport is enabled and configured.
 */
export function isLokiEnabled(): boolean {
  const config = getConfig();
  return config.enabled && !!config.host && !!config.username && !!config.password;
}

export default {
  initializeLokiTransport,
  sendToLoki,
  createLokiDestination,
  getLokiTransportConfig,
  isLokiEnabled,
};
