/**
 * Typed Error Hierarchy
 *
 * All application errors extend AppError and carry:
 *   - name          – class name, e.g. "ValidationError"
 *   - message       – human-readable description
 *   - statusCode    – HTTP status code (used by errorHandler middleware)
 *   - code          – machine-readable string enum (stable for programmatic checks)
 *   - isOperational – true = expected / handled; false = bug / crash-worthy
 *   - metadata      – arbitrary bag for context (query, field, toolName …)
 *
 * Usage:
 *   throw new ValidationError("email is required", { field: "email" });
 *   throw new ShopifyApiError("GraphQL query failed", { query, originalStatus: 429 });
 */

// ── Error codes (stable string enum) ────────────────────────────────────────

export const ErrorCode = {
  VALIDATION_ERROR: "VALIDATION_ERROR",
  AUTH_ERROR: "AUTH_ERROR",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  RATE_LIMITED: "RATE_LIMITED",
  SHOPIFY_API_ERROR: "SHOPIFY_API_ERROR",
  REDIS_ERROR: "REDIS_ERROR",
  MCP_ERROR: "MCP_ERROR",
  INTERNAL_ERROR: "INTERNAL_ERROR",
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

// ── Base class ──────────────────────────────────────────────────────────────

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly isOperational: boolean;
  public readonly metadata: Record<string, unknown>;

  constructor(
    message: string,
    statusCode: number = 500,
    code: ErrorCode = ErrorCode.INTERNAL_ERROR,
    isOperational: boolean = true,
    metadata: Record<string, unknown> = {}
  ) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = isOperational;
    this.metadata = metadata;

    // Maintain proper prototype chain for instanceof checks
    Object.setPrototypeOf(this, new.target.prototype);

    // Capture stack trace, excluding constructor
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }

  /**
   * Serialise for JSON responses. Subclasses can extend via `extraFields()`.
   */
  toJSON(): Record<string, unknown> {
    return {
      error: {
        name: this.name,
        code: this.code,
        message: this.message,
        statusCode: this.statusCode,
        ...this.extraFields(),
        ...(Object.keys(this.metadata).length > 0 ? { metadata: this.metadata } : {}),
      },
    };
  }

  /** Override in subclasses to add fields to toJSON() output. */
  protected extraFields(): Record<string, unknown> {
    return {};
  }
}

// ── Concrete error classes ──────────────────────────────────────────────────

/**
 * 400 – Request validation failures (missing fields, bad format, schema errors)
 */
export class ValidationError extends AppError {
  public readonly field?: string;

  constructor(message: string, metadata: Record<string, unknown> = {}) {
    super(message, 400, ErrorCode.VALIDATION_ERROR, true, metadata);
    this.field = metadata.field as string | undefined;
  }

  protected override extraFields(): Record<string, unknown> {
    return this.field ? { field: this.field } : {};
  }
}

/**
 * 401 – Authentication failures (missing/invalid token, expired session)
 */
export class AuthenticationError extends AppError {
  constructor(message: string = "Authentication required", metadata: Record<string, unknown> = {}) {
    super(message, 401, ErrorCode.AUTH_ERROR, true, metadata);
  }
}

/**
 * 403 – Authorization failures (valid identity but insufficient permissions)
 */
export class AuthorizationError extends AppError {
  constructor(message: string = "Access denied", metadata: Record<string, unknown> = {}) {
    super(message, 403, ErrorCode.FORBIDDEN, true, metadata);
  }
}

/**
 * 404 – Resource not found
 */
export class NotFoundError extends AppError {
  constructor(message: string = "Resource not found", metadata: Record<string, unknown> = {}) {
    super(message, 404, ErrorCode.NOT_FOUND, true, metadata);
  }
}

/**
 * 429 – Rate limit exceeded. Carries `retryAfterMs` for Retry-After header.
 */
export class RateLimitError extends AppError {
  public readonly retryAfterMs: number;

  constructor(
    message: string = "Rate limit exceeded",
    retryAfterMs: number = 5000,
    metadata: Record<string, unknown> = {}
  ) {
    super(message, 429, ErrorCode.RATE_LIMITED, true, { retryAfterMs, ...metadata });
    this.retryAfterMs = retryAfterMs;
  }

  protected override extraFields(): Record<string, unknown> {
    return { retryAfterMs: this.retryAfterMs };
  }
}

/**
 * 502 – Shopify API errors (GraphQL failures, HTTP errors from upstream)
 */
export class ShopifyApiError extends AppError {
  public readonly originalStatus?: number;
  public readonly query?: string;

  constructor(
    message: string,
    metadata: Record<string, unknown> & { originalStatus?: number; query?: string } = {}
  ) {
    const { originalStatus, query, ...rest } = metadata;
    super(message, 502, ErrorCode.SHOPIFY_API_ERROR, true, rest);
    this.originalStatus = originalStatus;
    this.query = query;
  }

  protected override extraFields(): Record<string, unknown> {
    const fields: Record<string, unknown> = {};
    if (this.originalStatus !== undefined) fields.originalStatus = this.originalStatus;
    // Don't expose query in production — handled by errorHandler
    return fields;
  }
}

/**
 * 503 – Redis connectivity / command errors
 */
export class RedisError extends AppError {
  constructor(message: string = "Redis unavailable", metadata: Record<string, unknown> = {}) {
    super(message, 503, ErrorCode.REDIS_ERROR, true, metadata);
  }
}

/**
 * 500 – MCP protocol / tool execution errors
 */
export class McpError extends AppError {
  public readonly toolName?: string;

  constructor(
    message: string,
    metadata: Record<string, unknown> & { toolName?: string } = {}
  ) {
    const { toolName, ...rest } = metadata;
    super(message, 500, ErrorCode.MCP_ERROR, true, rest);
    this.toolName = toolName;
  }

  protected override extraFields(): Record<string, unknown> {
    return this.toolName ? { toolName: this.toolName } : {};
  }
}

// ── Utility: wrap unknown caught values into AppError ───────────────────────

/**
 * Normalise any caught value into an AppError.
 * - If it's already an AppError, return as-is.
 * - If it's a plain Error, wrap it as a non-operational AppError.
 * - Otherwise stringify it.
 */
export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof Error) {
    const wrapped = new AppError(err.message, 500, ErrorCode.INTERNAL_ERROR, false);
    wrapped.stack = err.stack;
    return wrapped;
  }
  return new AppError(String(err), 500, ErrorCode.INTERNAL_ERROR, false);
}

/**
 * Type-guard for AppError instances.
 */
export function isAppError(err: unknown): err is AppError {
  return err instanceof AppError;
}

/**
 * Check if an error is operational (expected, handled gracefully).
 */
export function isOperationalError(err: unknown): boolean {
  if (err instanceof AppError) return err.isOperational;
  return false;
}
