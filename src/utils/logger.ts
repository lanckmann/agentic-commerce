import pino from "pino";
import pinoHttpModule from "pino-http";
import type { IncomingMessage, ServerResponse } from "http";
import type { SpanLike as _SpanLike } from "../types/telemetry.types.js";
import { hasSpanContext } from "../types/telemetry.types.js";

// Handle ESM/CJS module interop for pino-http
// This cast is required due to how pino-http exports differ between ESM/CJS
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const pinoHttp = pinoHttpModule as any;

/**
 * Production Logger Configuration
 * 
 * Uses Pino for high-performance JSON logging with sensitive field redaction.
 * All console.log/error/warn calls should be replaced with logger methods.
 */

const REDACTED_FIELDS = [
  "Authorization",
  "authorization",
  "token",
  "accessToken",
  "access_token",
  "refreshToken",
  "refresh_token",
  "clientSecret",
  "client_secret",
  "apiSecretKey",
  "cookie",
  "Cookie",
  "password",
  "secret",
  "X-Shopify-Access-Token",
  "X-Shopify-Storefront-Access-Token",
  "storefrontAccessToken",
  "multipassSecret",
  "code_verifier",
  "code_challenge",
  "customer_id",
  "state",
  "paymentToken",
  "credential",
  "email",
  "first_name",
  "last_name",
];

const redactPaths = REDACTED_FIELDS.flatMap((field) => [
  field,
  `*.${field}`,
  `headers.${field}`,
  `headers.${field.toLowerCase()}`,
  `body.${field}`,
  `query.${field}`,
  `params.${field}`,
  `req.headers.${field}`,
  `req.headers.${field.toLowerCase()}`,
  `res.headers.${field}`,
]);

/**
 * Mixin that injects OpenTelemetry traceId/spanId into every log line
 * for trace-log correlation. Lazy-loads the telemetry module to avoid
 * circular imports (telemetry.ts imports logger.ts).
 */
let _getActiveSpan: (() => { traceId?: string; spanId?: string } | null) | undefined;

function traceContextMixin(): Record<string, string> {
  try {
    // Lazy-load to break circular dependency
    if (!_getActiveSpan) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const mod = require("../lib/telemetry.js");
      if (mod?.getActiveSpan) {
        _getActiveSpan = mod.getActiveSpan;
      } else {
        _getActiveSpan = () => null;
      }
    }
    const span = _getActiveSpan!();
    if (span && hasSpanContext(span)) {
      const ctx = span.spanContext();
      if (ctx?.traceId) {
        return { traceId: ctx.traceId, spanId: ctx.spanId || "" };
      }
    }
  } catch {
    // Telemetry not loaded yet or not available — no-op
  }
  return {};
}

export const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  redact: {
    paths: redactPaths,
    censor: "[REDACTED]",
  },
  mixin: traceContextMixin,
  formatters: {
    level: (label) => ({ level: label }),
  },
  timestamp: pino.stdTimeFunctions.isoTime,
  base: {
    service: "agentic-commerce",
    version: process.env.npm_package_version || "1.0.0",
    env: process.env.NODE_ENV || "development",
  },
});

// Type for extended IncomingMessage with parsed query
interface ExtendedIncomingMessage extends IncomingMessage {
  query?: Record<string, unknown>;
}

export const httpLogger = pinoHttp({
  logger,
  autoLogging: {
    ignore: (req: IncomingMessage) => {
      const url = req.url || "";
      return url === "/health" || url === "/favicon.ico";
    },
  },
  customProps: (req: IncomingMessage) => {
    const extReq = req as ExtendedIncomingMessage;
    return {
      shop: req.headers["x-shopify-domain"] || extReq.query?.shop || "unknown",
    };
  },
  customSuccessMessage: (req: IncomingMessage, res: ServerResponse) => {
    return `${req.method} ${req.url} ${res.statusCode}`;
  },
  customErrorMessage: (req: IncomingMessage, res: ServerResponse, err: Error) => {
    return `${req.method} ${req.url} ${res.statusCode} - ${err.message}`;
  },
  customAttributeKeys: {
    req: "request",
    res: "response",
    err: "error",
    responseTime: "duration_ms",
  },
  serializers: {
    req: (req: IncomingMessage & { query?: Record<string, unknown>; params?: Record<string, unknown> }) => ({
      method: req.method,
      url: req.url,
      query: req.query,
      params: req.params,
      headers: {
        "user-agent": req.headers["user-agent"],
        "content-type": req.headers["content-type"],
        "x-shopify-domain": req.headers["x-shopify-domain"],
        "x-request-id": req.headers["x-request-id"],
      },
    }),
    res: (res: ServerResponse) => ({
      statusCode: res.statusCode,
    }),
  },
});

export default logger;
