/**
 * Express Middleware for OpenTelemetry Request Tracing
 *
 * Automatically creates spans for HTTP requests with:
 *  - Request method, URL, status code
 *  - Response time measurement
 *  - Shop domain (Shopify context)
 *  - W3C Trace Context propagation (trace ID, span ID, parent ID)
 *  - Error recording
 *
 * Usage:
 *   import { requestTracing } from './middleware/tracing.js';
 *   app.use(requestTracing());
 *
 * Environment variables:
 *   OTEL_ENABLED - Enable telemetry (required for this middleware to work)
 */

import { Request, Response, NextFunction } from 'express';
import { getTracer, recordException, addSpanAttributes, isTelemetryEnabled } from '../lib/telemetry.js';
import { logger } from '../utils/logger.js';

// ─── W3C Trace Context Helpers ──────────────────────────────────────────────

/**
 * Extract W3C trace context from request headers.
 * Format: traceparent: 00-{trace-id}-{span-id}-{trace-flags}
 */
function extractTraceContext(req: Request): {
  traceId?: string;
  parentSpanId?: string;
  traceFlags?: string;
} {
  const traceparent = req.headers.traceparent as string | undefined;

  if (!traceparent) return {};

  // Format: 00-{traceId}-{spanId}-{traceFlags}
  const parts = traceparent.split('-');
  if (parts.length !== 4) return {};

  return {
    traceId: parts[1],
    parentSpanId: parts[2],
    traceFlags: parts[3],
  };
}

/**
 * Generate W3C trace context header.
 * Format: 00-{trace-id}-{span-id}-{trace-flags}
 */
function generateTraceContext(traceId: string, spanId: string): string {
  return `00-${traceId}-${spanId}-01`;
}

/**
 * Generate a random 16-character hex string (for IDs).
 */
function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// ─── Request Tracer Middleware ──────────────────────────────────────────────

/**
 * Express middleware for request-level tracing.
 * Creates a span for each HTTP request and propagates trace context.
 *
 * Attached to request object:
 *   req.traceId - Unique request trace ID
 *   req.spanId - This request's span ID
 *
 * Attached to response headers:
 *   X-Trace-Id - Echo back the trace ID for client correlation
 *   traceparent - W3C Trace Context header for propagation
 *
 * @example
 *   app.use(requestTracing());
 */
export function requestTracing() {
  return (req: Request, res: Response, next: NextFunction): void => {
    // Skip if telemetry is disabled
    if (!isTelemetryEnabled()) {
      return next();
    }

    const startTime = Date.now();

    // Extract or generate trace IDs
    const incomingTrace = extractTraceContext(req);
    const traceId = incomingTrace.traceId || randomHex(8); // 16 hex chars
    const spanId = randomHex(8); // 16 hex chars

    // Attach to request for downstream use
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (req as any).traceId = traceId;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (req as any).spanId = spanId;

    // Set response headers for trace propagation
    res.setHeader('X-Trace-Id', traceId);
    res.setHeader('traceparent', generateTraceContext(traceId, spanId));

    // Get tracer and create span
    const tracer = getTracer();
    const method = req.method || 'UNKNOWN';
    const url = req.originalUrl || req.url || '/';
    const spanName = `${method} ${url}`;

    // Create span with initial attributes
    const span = tracer.startSpan(spanName, {
      attributes: {
        'http.method': method,
        'http.url': url,
        'http.scheme': req.protocol || 'http',
        'http.host': req.hostname || 'unknown',
        'http.target': req.path || '/',
        'http.client_ip': req.ip || 'unknown',
        'trace.id': traceId,
        'trace.span_id': spanId,
        'trace.parent_span_id': incomingTrace.parentSpanId || 'none',
      },
    });

    // Add shop domain if available (Shopify context)
    const shop = extractShopDomain(req, res);
    if (shop) {
      span.setAttributes({ 'shopify.shop': shop, 'merchant.shop': shop });
    }

    // Add request ID if available (from other middleware)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const requestId = (req as any).requestId || req.headers['x-request-id'];
    if (requestId) {
      span.setAttributes({ 'request.id': String(requestId) });
    }

    // Capture response event
    res.on('finish', () => {
      const duration = Date.now() - startTime;
      const statusCode = res.statusCode || 500;

      // Add response attributes
      span.setAttributes({
        'http.status_code': statusCode,
        'http.response_time_ms': duration,
      });

      // Add event with summary
      const statusCategory = statusCode >= 500 ? 'error' : statusCode >= 400 ? 'client_error' : 'success';
      span.addEvent('http.response', {
        status_code: statusCode,
        duration_ms: duration,
        category: statusCategory,
      });

      // Record slow requests as warnings
      if (duration > 1000) {
        span.addEvent('slow_request', { duration_ms: duration, threshold_ms: 1000 });
      }

      // Log to structured logger
      const logMeta = {
        traceId,
        spanId,
        method,
        url,
        status: statusCode,
        duration_ms: duration,
        ...(shop ? { shop } : {}),
      };

      if (statusCode >= 500) {
        logger.error(logMeta, 'Request error');
      } else if (statusCode >= 400) {
        logger.warn(logMeta, 'Client error');
      } else if (duration > 1000) {
        logger.warn(logMeta, 'Slow request');
      } else {
        logger.debug(logMeta, 'Request completed');
      }

      span.end();
    });

    // Handle errors
    res.on('error', (err: Error) => {
      recordException(err, span);
      span.addEvent('http.error', { error: err.message });
    });

    // Continue
    next();
  };
}

// ─── Helpers ────────────────────────────────────────────────────────────────

/**
 * Extract shop domain from various sources in request.
 * Used to tag spans with Shopify merchant context.
 */
function extractShopDomain(req: Request, res: Response): string | null {
  // 1. From Shopify session (most trustworthy)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sessionShop = (res.locals as any)?.shopify?.session?.shop;
  if (isValidShopDomain(sessionShop)) {
    return sessionShop;
  }

  // 2. From X-Shopify-Domain header
  const headerShop = req.headers['x-shopify-domain'] as string | undefined;
  if (isValidShopDomain(headerShop)) {
    return headerShop ?? null;
  }

  // 3. From query parameter
  const queryShop = req.query.shop as string | undefined;
  if (isValidShopDomain(queryShop)) {
    return queryShop ?? null;
  }

  return null;
}

/**
 * Validate Shopify shop domain format.
 */
function isValidShopDomain(shop: unknown): boolean {
  if (!shop || typeof shop !== 'string') return false;
  return /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/.test(shop);
}

// ─── Request Enrichment Helpers ──────────────────────────────────────────────

/**
 * Add custom attributes to the current request's span.
 * Useful in route handlers to add business context.
 *
 * @param attributes - Key-value pairs to add
 *
 * @example
 *   router.get('/orders/:id', (req, res) => {
 *     enrichTraceContext(req, { orderId: req.params.id });
 *   });
 */
export function enrichTraceContext(req: Request, attributes: Record<string, unknown>): void {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const traceId = (req as any).traceId;
  if (traceId) {
    addSpanAttributes({ ...attributes, 'request.enriched': true });
  }
}

/**
 * Get trace context from request for use in external requests.
 * Returns W3C Trace Context header suitable for propagation.
 *
 * @param req - Express request
 * @returns Trace context headers for propagation
 *
 * @example
 *   const traceHeaders = getTraceContextHeaders(req);
 *   const response = await fetch(url, {
 *     headers: { ...traceHeaders }
 *   });
 */
export function getTraceContextHeaders(req: Request): Record<string, string> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const traceId = (req as any).traceId;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const spanId = (req as any).spanId;

  if (!traceId || !spanId) {
    return {};
  }

  // Generate child span ID for downstream service
  const childSpanId = randomHex(8);

  return {
    traceparent: generateTraceContext(traceId, childSpanId),
    'x-trace-id': traceId,
    'x-parent-span-id': spanId,
  };
}

// Export types for use in handlers
export interface TraceContext {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
}

/**
 * Extract trace context from request.
 */
export function getTraceContext(req: Request): TraceContext | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const traceId = (req as any).traceId;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const spanId = (req as any).spanId;

  if (!traceId || !spanId) return null;

  return {
    traceId,
    spanId,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    parentSpanId: (req as any).parentSpanId,
  };
}
