/**
 * Express Error-Handling Middleware
 *
 * Catches all errors that reach the Express error pipeline and returns
 * a structured JSON response.
 *
 *   - AppError subclasses → use their statusCode, code, message
 *   - Unknown errors      → 500, generic message (no stack in prod)
 *   - Logs every error via Pino
 *   - Tracks error_count metric on the response for downstream monitoring
 */

import type { Request, Response, NextFunction } from "express";
import { logger } from "../utils/logger.js";
import {
  AppError,
  isAppError,
  toAppError,
  ErrorCode,
} from "../errors/index.js";
import { getExtraFields, hasRetryAfter } from "../types/errors.types.js";

// ── Metrics tracking ────────────────────────────────────────────────────────

interface ErrorMetrics {
  totalCount: number;
  byCode: Record<string, number>;
  lastErrorAt: string | null;
}

const errorMetrics: ErrorMetrics = {
  totalCount: 0,
  byCode: {},
  lastErrorAt: null,
};

export function getErrorMetrics(): Readonly<ErrorMetrics> {
  return { ...errorMetrics };
}

export function resetErrorMetrics(): void {
  errorMetrics.totalCount = 0;
  errorMetrics.byCode = {};
  errorMetrics.lastErrorAt = null;
}

// ── Helpers ─────────────────────────────────────────────────────────────────

const IS_PRODUCTION = process.env.NODE_ENV === "production";

function sanitiseForClient(appErr: AppError): Record<string, unknown> {
  const body: Record<string, unknown> = {
    error: {
      code: appErr.code,
      message: appErr.isOperational
        ? appErr.message
        : "An unexpected error occurred",
      statusCode: appErr.statusCode,
    },
  };

  const errorObj = body.error as Record<string, unknown>;

  // Include extra fields from subclass (retryAfterMs, toolName, field, …)
  const extra = getExtraFields(appErr);
  for (const [k, v] of Object.entries(extra)) {
    errorObj[k] = v;
  }

  // Metadata — only for operational errors in non-prod
  if (!IS_PRODUCTION && appErr.isOperational && Object.keys(appErr.metadata).length > 0) {
    errorObj.metadata = appErr.metadata;
  }

  // Stack trace — never in prod, only for non-operational in dev
  if (!IS_PRODUCTION && !appErr.isOperational && appErr.stack) {
    errorObj.stack = appErr.stack;
  }

  return body;
}

// ── Middleware ───────────────────────────────────────────────────────────────

/**
 * Express error handler — mount as the LAST middleware.
 *
 * ```ts
 * app.use(errorHandler);
 * ```
 */
export function errorHandler(
  err: Error | AppError | unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  const appErr = isAppError(err) ? err : toAppError(err);

  // ── Metrics ───────────────────────────────────────────────────────────
  errorMetrics.totalCount++;
  errorMetrics.byCode[appErr.code] = (errorMetrics.byCode[appErr.code] ?? 0) + 1;
  errorMetrics.lastErrorAt = new Date().toISOString();

  // ── Logging ───────────────────────────────────────────────────────────
  const logPayload = {
    err: {
      name: appErr.name,
      code: appErr.code,
      message: appErr.message,
      statusCode: appErr.statusCode,
      isOperational: appErr.isOperational,
      metadata: appErr.metadata,
      ...(appErr.stack && !IS_PRODUCTION ? { stack: appErr.stack } : {}),
    },
    url: _req.originalUrl,
    method: _req.method,
  };

  if (appErr.isOperational) {
    // Expected errors — warn level
    logger.warn(logPayload, `[ErrorHandler] ${appErr.code}: ${appErr.message}`);
  } else {
    // Unexpected errors — error level (potential bugs)
    logger.error(logPayload, `[ErrorHandler] UNEXPECTED: ${appErr.message}`);
  }

  // ── Response ──────────────────────────────────────────────────────────
  if (res.headersSent) {
    // Can't send another response — just log and bail
    return;
  }

  const statusCode = appErr.statusCode;
  const responseBody = sanitiseForClient(appErr);

  // Set Retry-After header for rate limit errors
  if (appErr.code === ErrorCode.RATE_LIMITED && hasRetryAfter(appErr)) {
    const retryAfterSeconds = Math.ceil(appErr.retryAfterMs / 1000);
    res.setHeader("Retry-After", String(retryAfterSeconds));
  }

  res.status(statusCode).json(responseBody);
}

/**
 * Catch-all for unhandled 404s — mount BEFORE errorHandler.
 *
 * ```ts
 * app.use(notFoundHandler);
 * app.use(errorHandler);
 * ```
 */
export async function notFoundHandler(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const { NotFoundError } = await import("../errors/index.js");
  next(new NotFoundError(`Route not found: ${req.method} ${req.originalUrl}`));
}
