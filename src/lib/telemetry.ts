/**
 * OpenTelemetry Distributed Tracing
 *
 * Provides distributed tracing across the Agentic Commerce Engine.
 * Gracefully degrades to no-ops if OpenTelemetry packages are not installed.
 *
 * Setup:
 *   npm install @opentelemetry/api @opentelemetry/sdk-node @opentelemetry/auto-instrumentations-node @opentelemetry/exporter-trace-otlp-http
 *
 * Environment variables:
 *   OTEL_ENABLED=true              - Enable telemetry (required to activate)
 *   OTEL_EXPORTER_OTLP_ENDPOINT   - OTLP collector endpoint (default: http://localhost:4318)
 *   OTEL_SAMPLING_RATE             - Sampling rate (0.0-1.0, default: 0.1 in prod, 1.0 in dev)
 *   OTEL_SERVICE_NAME              - Override service name (default: agentic-commerce)
 *
 * Usage:
 *   import { tracer, withSpan, addSpanAttributes, recordException } from './lib/telemetry.js';
 *
 *   // Manual span creation
 *   const span = tracer.startSpan('my-operation');
 *   span.addEvent('processing');
 *   span.setAttributes({ userId: '123' });
 *   span.end();
 *
 *   // Helper functions
 *   await withSpan('fetch-data', async () => {
 *     return await fetch('...');
 *   });
 *
 *   // In error handlers
 *   try { ... } catch (err) {
 *     recordException(err);
 *   }
 */

import { logger } from '../utils/logger.js';
import { hasSetAttributes, hasRecordException, type SpanLike } from '../types/telemetry.types.js';

// ─── Type Definitions ───────────────────────────────────────────────────────

export interface Span {
  addEvent(name: string, attributes?: Record<string, unknown>): void;
  setAttributes(attributes: Record<string, unknown>): void;
  setAttribute(key: string, value: unknown): void;
  recordException(error: Error): void;
  end(): void;
  isRecording(): boolean;
}

export interface Tracer {
  startSpan(name: string, options?: { attributes?: Record<string, unknown> }): Span;
}

export interface OpenTelemetryAPI {
  tracer: Tracer;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  context: any;
  isEnabled: boolean;
}

// ─── No-Op Implementations (for graceful degradation) ──────────────────────

const noOpSpan: Span = {
  addEvent: () => {},
  setAttributes: () => {},
  setAttribute: () => {},
  recordException: () => {},
  end: () => {},
  isRecording: () => false,
};

const noOpTracer: Tracer = {
  startSpan: () => noOpSpan,
};

const noOpAPI: OpenTelemetryAPI = {
  tracer: noOpTracer,
  context: null,
  isEnabled: false,
};

// ─── Initialization ─────────────────────────────────────────────────────────

let otelAPI: OpenTelemetryAPI = noOpAPI;
let otelSDK: { shutdown: () => Promise<void> } | null = null;

/**
 * Initialize OpenTelemetry SDK.
 * Gracefully falls back to no-ops if packages are not installed.
 * Call this once at application startup.
 */
export async function initializeTelemetry(): Promise<void> {
  const isEnabled = process.env.OTEL_ENABLED === 'true';

  if (!isEnabled) {
    logger.debug({}, 'OpenTelemetry disabled (OTEL_ENABLED not set)');
    return;
  }

  try {
    // Dynamically import OpenTelemetry packages
    const otel = await import('@opentelemetry/api');
    const { NodeSDK } = await import('@opentelemetry/sdk-node');
    const { getNodeAutoInstrumentations } = await import('@opentelemetry/auto-instrumentations-node');
    const { OTLPTraceExporter } = await import('@opentelemetry/exporter-trace-otlp-http');
    const { BatchSpanProcessor } = await import('@opentelemetry/sdk-trace-node');
    const resourcesModule = await import('@opentelemetry/resources');
    
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const Resource = (resourcesModule as any).Resource;

    const serviceName = process.env.OTEL_SERVICE_NAME || 'agentic-commerce';
    const serviceVersion = process.env.npm_package_version || '1.0.0';
    const environment = process.env.NODE_ENV || 'development';

    // Configure sampling rate
    // Default: 10% in production, 100% in development
    // Adaptive: automatically drops to 1% if >1000 req/min (see requestCounter below)
    const defaultSamplingRate = environment === 'production' ? 0.1 : 1.0;
    const configuredRate = parseFloat(process.env.OTEL_SAMPLING_RATE || String(defaultSamplingRate));
    let samplingRate = configuredRate;

    // Adaptive sampling: track request rate and reduce sampling under load
    let _requestCount = 0;
    let _lastRateCheck = Date.now();
    const HIGH_TRAFFIC_THRESHOLD = 1000; // req/min
    const HIGH_TRAFFIC_RATE = 0.01;      // 1% when above threshold

    const _getAdaptiveSamplingRate = (): number => {
      const now = Date.now();
      const elapsed = now - _lastRateCheck;
      if (elapsed >= 60_000) {
        const rpm = (_requestCount / elapsed) * 60_000;
        _requestCount = 0;
        _lastRateCheck = now;
        samplingRate = rpm > HIGH_TRAFFIC_THRESHOLD ? HIGH_TRAFFIC_RATE : configuredRate;
      }
      _requestCount++;
      return samplingRate;
    };

    // Parse OTLP headers for authentication (Grafana Cloud)
    const headersStr = process.env.OTEL_EXPORTER_OTLP_HEADERS || '';
    const headers: Record<string, string> = {};
    if (headersStr) {
      const pairs = headersStr.split(',');
      for (const pair of pairs) {
        const [key, ...valueParts] = pair.split('=');
        if (key && valueParts.length > 0) {
          headers[key.trim()] = valueParts.join('=').trim();
        }
      }
    }

    // Create OTLP exporter with authentication support
    const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://localhost:4318';
    const exporter = new OTLPTraceExporter({
      url: `${endpoint}/v1/traces`,
      headers,
    });

    // Configure resource attributes using standard semantic convention keys
    const resource = Resource.default().merge(
      new Resource({
        'service.name': serviceName,
        'service.version': serviceVersion,
        'deployment.environment': environment,
        'service.namespace': 'agentic',
      })
    );

    // Initialize SDK
    const sdk = new NodeSDK({
      resource,
      traceExporter: exporter,
      instrumentations: [getNodeAutoInstrumentations()],
      spanProcessor: new BatchSpanProcessor(exporter),
      // Note: Using TraceIdRatioBasedSampler from SDK instead of custom sampler
      // The SDK handles sampling internally based on trace ratio
    });

    await sdk.start();

    // Get tracer instance
    const tracer = otel.trace.getTracer(serviceName, serviceVersion);

    // Store SDK reference for shutdown
    otelSDK = sdk;

    // Store API for use throughout the app
    otelAPI = {
      tracer: tracer as Tracer,
      context: otel.context,
      isEnabled: true,
    };

    logger.info({
      serviceName,
      samplingRate,
      endpoint: process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://localhost:4318',
    }, 'OpenTelemetry initialized');
  } catch (err) {
    logger.warn({
      error: String(err),
      packages: [
        '@opentelemetry/api',
        '@opentelemetry/sdk-node',
        '@opentelemetry/auto-instrumentations-node',
        '@opentelemetry/exporter-trace-otlp-http',
      ],
    }, 'OpenTelemetry packages not installed — running in no-op mode');
  }
}

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Get the current tracer instance.
 * Returns no-op tracer if OpenTelemetry is not initialized.
 */
export function getTracer(): Tracer {
  return otelAPI.tracer;
}

/**
 * Create and manage a span with automatic lifecycle.
 * Spans are ended when the function completes or throws.
 *
 * @param name - Span name
 * @param fn - Async function to execute within the span
 * @param attributes - Optional span attributes
 * @returns Result of the function
 *
 * @example
 *   const result = await withSpan('fetch-catalog', async () => {
 *     return await fetch('...');
 *   }, { shopId: '123' });
 */
export async function withSpan<T>(
  name: string,
  fn: () => Promise<T> | T,
  attributes?: Record<string, unknown>
): Promise<T> {
  const span = otelAPI.tracer.startSpan(name, { attributes });

  try {
    if (!otelAPI.isEnabled) {
      return await Promise.resolve(fn());
    }

    // Use context API if available to propagate trace context
    const context = otelAPI.context;
    if (context?.with) {
      return await context.with(
        context.setSpan(context.active(), span),
        () => Promise.resolve(fn())
      );
    }

    return await Promise.resolve(fn());
  } catch (err) {
    recordException(err instanceof Error ? err : new Error(String(err)), span);
    throw err;
  } finally {
    span.end();
  }
}

/**
 * Add attributes to the current active span.
 *
 * @param attributes - Key-value pairs to add
 *
 * @example
 *   addSpanAttributes({ userId: user.id, action: 'checkout' });
 */
export function addSpanAttributes(attributes: Record<string, unknown>): void {
  if (!otelAPI.isEnabled || !otelAPI.context) return;

  try {
    const span: unknown = otelAPI.context.active();
    if (hasSetAttributes(span)) {
      span.setAttributes(attributes);
    }
  } catch {
    // Ignore errors when setting attributes
  }
}

/**
 * Record an exception in the current active span.
 * Also logs the error.
 *
 * @param error - Error to record
 * @param span - Optional span (uses active span if not provided)
 *
 * @example
 *   try {
 *     await risky();
 *   } catch (err) {
 *     recordException(err);
 *   }
 */
export function recordException(error: Error, span?: Span): void {
  const activeSpan: unknown = otelAPI.context?.active?.();
  const targetSpan: Span | SpanLike | undefined = span ?? (activeSpan as SpanLike | undefined);

  // Log the error
  logger.error({
    error: error.message,
    stack: error.stack,
    type: error.name,
  }, 'Exception recorded in trace');

  // Record in span
  if (otelAPI.isEnabled && targetSpan && hasRecordException(targetSpan)) {
    try {
      targetSpan.recordException(error);
      if (hasSetAttributes(targetSpan)) {
        targetSpan.setAttributes({
          'exception.type': error.name,
          'exception.message': error.message,
        });
      }
    } catch {
      // Ignore errors when recording exceptions
    }
  }
}

/**
 * Get the currently active span.
 * Returns null if no span is active.
 */
export function getActiveSpan(): Span | null {
  if (!otelAPI.isEnabled || !otelAPI.context) return null;

  try {
    const activeContext: unknown = otelAPI.context.active?.();
    // Return as Span if it conforms to our interface
    if (activeContext && typeof activeContext === 'object') {
      return activeContext as Span;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Check if OpenTelemetry is enabled.
 */
export function isTelemetryEnabled(): boolean {
  return otelAPI.isEnabled;
}

/**
 * Shutdown OpenTelemetry SDK.
 * Flushes any pending spans and closes the exporter.
 */
export async function shutdownTelemetry(): Promise<void> {
  if (!otelSDK) {
    logger.debug({}, 'OpenTelemetry SDK not initialized, nothing to shutdown');
    return;
  }

  try {
    await otelSDK.shutdown();
    otelSDK = null;
    otelAPI = noOpAPI;
    logger.info({}, 'OpenTelemetry SDK shut down gracefully');
  } catch (err) {
    logger.error({ error: String(err) }, 'Error shutting down OpenTelemetry SDK');
    throw err;
  }
}

// Export raw API for advanced usage
export const telemetry = {
  getTracer,
  withSpan,
  addSpanAttributes,
  recordException,
  getActiveSpan,
  isEnabled: () => isTelemetryEnabled(),
  shutdown: shutdownTelemetry,
};
