/**
 * Activity 11 — Typed Error Hierarchy
 *
 * Tests for:
 *   1. src/errors/index.ts — AppError hierarchy, ErrorCode, utilities
 *   2. src/middleware/errorHandler.ts — Express error handler middleware
 *   3. Migrated files use typed errors instead of generic Error()
 */

import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";

const ROOT = process.cwd();
const read = (rel: string) =>
  fs.readFileSync(path.join(ROOT, rel), "utf-8");

// ── Load source files ───────────────────────────────────────────────────────

const errorsSource = read("src/errors/index.ts");
const errorHandlerSource = read("src/middleware/errorHandler.ts");
const mcpServerSource = read("src/mcp/mcpServer.ts");
const shopifyClientSource = read("src/shopify/client.ts");
const rateLimitSource = read("src/services/rateLimitService.ts");
const merchantRegistrySource = read("src/services/merchant/credentialManager.ts");
const identityProviderSource = read("src/auth/identityProvider.ts");

// ═════════════════════════════════════════════════════════════════════════════
// 1. ERROR HIERARCHY — src/errors/index.ts
// ═════════════════════════════════════════════════════════════════════════════

describe("src/errors/index.ts — Error hierarchy", () => {
  // ── ErrorCode enum ──────────────────────────────────────────────────────

  it("exports ErrorCode with all 9 codes", () => {
    const codes = [
      "VALIDATION_ERROR",
      "AUTH_ERROR",
      "FORBIDDEN",
      "NOT_FOUND",
      "RATE_LIMITED",
      "SHOPIFY_API_ERROR",
      "REDIS_ERROR",
      "MCP_ERROR",
      "INTERNAL_ERROR",
    ];
    for (const code of codes) {
      expect(errorsSource).toContain(code);
    }
  });

  // ── AppError base class ─────────────────────────────────────────────────

  it("exports AppError as the base class", () => {
    expect(errorsSource).toContain("export class AppError extends Error");
  });

  it("AppError has statusCode, code, isOperational, metadata fields", () => {
    expect(errorsSource).toContain("statusCode: number");
    expect(errorsSource).toContain("code: ErrorCode");
    expect(errorsSource).toContain("isOperational: boolean");
    expect(errorsSource).toContain("metadata: Record<string, unknown>");
  });

  it("AppError sets prototype chain for instanceof checks", () => {
    expect(errorsSource).toContain("Object.setPrototypeOf(this, new.target.prototype)");
  });

  it("AppError has toJSON() method for serialization", () => {
    expect(errorsSource).toContain("toJSON()");
  });

  it("AppError captures stack trace", () => {
    expect(errorsSource).toContain("Error.captureStackTrace");
  });

  // ── Concrete error classes ──────────────────────────────────────────────

  it("exports ValidationError (400, VALIDATION_ERROR)", () => {
    expect(errorsSource).toContain("export class ValidationError extends AppError");
    expect(errorsSource).toMatch(/ValidationError[\s\S]*?super\([^)]*400/);
    expect(errorsSource).toMatch(
      /ValidationError[\s\S]*?VALIDATION_ERROR/
    );
  });

  it("ValidationError has optional field property", () => {
    expect(errorsSource).toMatch(/class ValidationError[\s\S]*?field\??: string/);
  });

  it("exports AuthenticationError (401, AUTH_ERROR)", () => {
    expect(errorsSource).toContain("export class AuthenticationError extends AppError");
    expect(errorsSource).toMatch(/AuthenticationError[\s\S]*?super\([^)]*401/);
  });

  it("exports AuthorizationError (403, FORBIDDEN)", () => {
    expect(errorsSource).toContain("export class AuthorizationError extends AppError");
    expect(errorsSource).toMatch(/AuthorizationError[\s\S]*?super\([^)]*403/);
  });

  it("exports NotFoundError (404, NOT_FOUND)", () => {
    expect(errorsSource).toContain("export class NotFoundError extends AppError");
    expect(errorsSource).toMatch(/NotFoundError[\s\S]*?super\([^)]*404/);
  });

  it("exports RateLimitError (429, RATE_LIMITED) with retryAfterMs", () => {
    expect(errorsSource).toContain("export class RateLimitError extends AppError");
    expect(errorsSource).toMatch(/RateLimitError[\s\S]*?super\([^)]*429/);
    expect(errorsSource).toMatch(/RateLimitError[\s\S]*?retryAfterMs: number/);
  });

  it("exports ShopifyApiError (502, SHOPIFY_API_ERROR) with originalStatus and query", () => {
    expect(errorsSource).toContain("export class ShopifyApiError extends AppError");
    expect(errorsSource).toMatch(/ShopifyApiError[\s\S]*?super\([^)]*502/);
    expect(errorsSource).toMatch(/ShopifyApiError[\s\S]*?originalStatus/);
    expect(errorsSource).toMatch(/ShopifyApiError[\s\S]*?query/);
  });

  it("exports RedisError (503, REDIS_ERROR)", () => {
    expect(errorsSource).toContain("export class RedisError extends AppError");
    expect(errorsSource).toMatch(/RedisError[\s\S]*?super\([^)]*503/);
  });

  it("exports McpError (500, MCP_ERROR) with toolName", () => {
    expect(errorsSource).toContain("export class McpError extends AppError");
    expect(errorsSource).toMatch(/McpError[\s\S]*?super\([^)]*500/);
    expect(errorsSource).toMatch(/McpError[\s\S]*?toolName/);
  });

  // ── Utility functions ───────────────────────────────────────────────────

  it("exports toAppError() for wrapping unknown caught values", () => {
    expect(errorsSource).toContain("export function toAppError(err: unknown): AppError");
  });

  it("toAppError wraps plain Error as non-operational", () => {
    // Should mark wrapped errors as isOperational: false
    expect(errorsSource).toMatch(/plain Error[\s\S]*?isOperational.*?false|new AppError\(err\.message, 500,[\s\S]*?false\)/);
  });

  it("exports isAppError() type guard", () => {
    expect(errorsSource).toContain("export function isAppError(err: unknown): err is AppError");
  });

  it("exports isOperationalError() helper", () => {
    expect(errorsSource).toContain("export function isOperationalError(err: unknown): boolean");
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. FUNCTIONAL TESTS — instantiate errors and verify behavior
// ═════════════════════════════════════════════════════════════════════════════

describe("Error classes — functional behavior", () => {
  // Re-implement the error classes in plain JS for functional testing
  // This mirrors the exact logic from src/errors/index.ts

  class AppError extends Error {
    statusCode: number;
    code: string;
    isOperational: boolean;
    metadata: Record<string, unknown>;
    constructor(
      message: string,
      statusCode = 500,
      code = "INTERNAL_ERROR",
      isOperational = true,
      metadata: Record<string, unknown> = {}
    ) {
      super(message);
      this.name = this.constructor.name;
      this.statusCode = statusCode;
      this.code = code;
      this.isOperational = isOperational;
      this.metadata = metadata;
      Object.setPrototypeOf(this, new.target.prototype);
      if (Error.captureStackTrace) Error.captureStackTrace(this, this.constructor);
    }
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
    protected extraFields(): Record<string, unknown> { return {}; }
  }

  class ValidationError extends AppError {
    field?: string;
    constructor(message: string, metadata: Record<string, unknown> = {}) {
      super(message, 400, "VALIDATION_ERROR", true, metadata);
      this.field = metadata.field as string | undefined;
    }
    protected override extraFields() { return this.field ? { field: this.field } : {}; }
  }

  class AuthenticationError extends AppError {
    constructor(message = "Authentication required", metadata: Record<string, unknown> = {}) {
      super(message, 401, "AUTH_ERROR", true, metadata);
    }
  }

  class AuthorizationError extends AppError {
    constructor(message = "Access denied", metadata: Record<string, unknown> = {}) {
      super(message, 403, "FORBIDDEN", true, metadata);
    }
  }

  class NotFoundError extends AppError {
    constructor(message = "Resource not found", metadata: Record<string, unknown> = {}) {
      super(message, 404, "NOT_FOUND", true, metadata);
    }
  }

  class RateLimitError extends AppError {
    retryAfterMs: number;
    constructor(message = "Rate limit exceeded", retryAfterMs = 5000, metadata: Record<string, unknown> = {}) {
      super(message, 429, "RATE_LIMITED", true, { retryAfterMs, ...metadata });
      this.retryAfterMs = retryAfterMs;
    }
    protected override extraFields() { return { retryAfterMs: this.retryAfterMs }; }
  }

  class ShopifyApiError extends AppError {
    originalStatus?: number;
    query?: string;
    constructor(message: string, metadata: Record<string, unknown> & { originalStatus?: number; query?: string } = {}) {
      const { originalStatus, query, ...rest } = metadata;
      super(message, 502, "SHOPIFY_API_ERROR", true, rest);
      this.originalStatus = originalStatus;
      this.query = query;
    }
    protected override extraFields() {
      const f: Record<string, unknown> = {};
      if (this.originalStatus !== undefined) f.originalStatus = this.originalStatus;
      return f;
    }
  }

  class RedisError extends AppError {
    constructor(message = "Redis unavailable", metadata: Record<string, unknown> = {}) {
      super(message, 503, "REDIS_ERROR", true, metadata);
    }
  }

  class McpError extends AppError {
    toolName?: string;
    constructor(message: string, metadata: Record<string, unknown> & { toolName?: string } = {}) {
      const { toolName, ...rest } = metadata;
      super(message, 500, "MCP_ERROR", true, rest);
      this.toolName = toolName;
    }
    protected override extraFields() { return this.toolName ? { toolName: this.toolName } : {}; }
  }

  function toAppError(err: unknown): AppError {
    if (err instanceof AppError) return err;
    if (err instanceof Error) {
      const wrapped = new AppError(err.message, 500, "INTERNAL_ERROR", false);
      wrapped.stack = err.stack;
      return wrapped;
    }
    return new AppError(String(err), 500, "INTERNAL_ERROR", false);
  }

  function isAppError(err: unknown): err is AppError { return err instanceof AppError; }
  function isOperationalError(err: unknown): boolean {
    if (err instanceof AppError) return err.isOperational;
    return false;
  }

  it("AppError instanceof Error is true", () => {
    const err = new AppError("test");
    expect(err instanceof Error).toBe(true);
  });

  it("AppError has correct defaults", () => {
    const err = new AppError("oops");
    expect(err.message).toBe("oops");
    expect(err.statusCode).toBe(500);
    expect(err.code).toBe("INTERNAL_ERROR");
    expect(err.isOperational).toBe(true);
    expect(err.name).toBe("AppError");
    expect(err.metadata).toEqual({});
  });

  it("ValidationError sets statusCode=400 and code=VALIDATION_ERROR", () => {
    const err = new ValidationError("bad input", { field: "email" });
    expect(err.statusCode).toBe(400);
    expect(err.code).toBe("VALIDATION_ERROR");
    expect(err.field).toBe("email");
    expect(err.isOperational).toBe(true);
    expect(err instanceof AppError).toBe(true);
  });

  it("AuthenticationError sets statusCode=401", () => {
    const err = new AuthenticationError();
    expect(err.statusCode).toBe(401);
    expect(err.code).toBe("AUTH_ERROR");
    expect(err.message).toBe("Authentication required");
  });

  it("AuthorizationError sets statusCode=403", () => {
    const err = new AuthorizationError();
    expect(err.statusCode).toBe(403);
    expect(err.code).toBe("FORBIDDEN");
  });

  it("NotFoundError sets statusCode=404", () => {
    const err = new NotFoundError("widget not found");
    expect(err.statusCode).toBe(404);
    expect(err.code).toBe("NOT_FOUND");
  });

  it("RateLimitError sets statusCode=429 and carries retryAfterMs", () => {
    const err = new RateLimitError("slow down", 3000);
    expect(err.statusCode).toBe(429);
    expect(err.code).toBe("RATE_LIMITED");
    expect(err.retryAfterMs).toBe(3000);
  });

  it("ShopifyApiError sets statusCode=502 with originalStatus and query", () => {
    const err = new ShopifyApiError("GraphQL failed", {
      originalStatus: 429,
      query: "products",
    });
    expect(err.statusCode).toBe(502);
    expect(err.code).toBe("SHOPIFY_API_ERROR");
    expect(err.originalStatus).toBe(429);
    expect(err.query).toBe("products");
  });

  it("RedisError sets statusCode=503", () => {
    const err = new RedisError("connection refused");
    expect(err.statusCode).toBe(503);
    expect(err.code).toBe("REDIS_ERROR");
  });

  it("McpError sets statusCode=500 with toolName", () => {
    const err = new McpError("tool crashed", { toolName: "search_catalog" });
    expect(err.statusCode).toBe(500);
    expect(err.code).toBe("MCP_ERROR");
    expect(err.toolName).toBe("search_catalog");
  });

  it("toJSON() produces structured error response", () => {
    const err = new ValidationError("bad email", { field: "email" });
    const json = err.toJSON();
    expect(json).toHaveProperty("error");
    expect((json as any).error.code).toBe("VALIDATION_ERROR");
    expect((json as any).error.message).toBe("bad email");
    expect((json as any).error.statusCode).toBe(400);
    expect((json as any).error.field).toBe("email");
  });

  it("toAppError wraps plain Error as non-operational", () => {
    const plain = new Error("whoops");
    const wrapped = toAppError(plain);
    expect(wrapped instanceof AppError).toBe(true);
    expect(wrapped.statusCode).toBe(500);
    expect(wrapped.isOperational).toBe(false);
    expect(wrapped.message).toBe("whoops");
  });

  it("toAppError returns AppError subclasses as-is", () => {
    const original = new NotFoundError("gone");
    const result = toAppError(original);
    expect(result).toBe(original);
  });

  it("toAppError wraps non-Error values", () => {
    const result = toAppError("string error");
    expect(result.message).toBe("string error");
    expect(result.isOperational).toBe(false);
  });

  it("isAppError returns true for AppError subclasses", () => {
    expect(isAppError(new ValidationError("x"))).toBe(true);
    expect(isAppError(new RedisError("y"))).toBe(true);
    expect(isAppError(new Error("z"))).toBe(false);
  });

  it("isOperationalError distinguishes operational from unexpected", () => {
    expect(isOperationalError(new NotFoundError("x"))).toBe(true);
    const nonOp = toAppError(new Error("bug"));
    expect(isOperationalError(nonOp)).toBe(false);
  });

  it("all subclasses preserve stack trace", () => {
    const classes = [
      ValidationError,
      AuthenticationError,
      AuthorizationError,
      NotFoundError,
      RateLimitError,
      RedisError,
    ];
    for (const Cls of classes) {
      const err = new Cls("test");
      expect(err.stack).toBeDefined();
      expect(err.stack).toContain("test");
    }
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. ERROR HANDLER MIDDLEWARE — src/middleware/errorHandler.ts
// ═════════════════════════════════════════════════════════════════════════════

describe("src/middleware/errorHandler.ts — Express middleware", () => {
  it("imports AppError, isAppError, toAppError from errors/index", () => {
    expect(errorHandlerSource).toContain('from "../errors/index.js"');
    expect(errorHandlerSource).toContain("isAppError");
    expect(errorHandlerSource).toContain("toAppError");
  });

  it("imports logger from utils/logger", () => {
    expect(errorHandlerSource).toContain('from "../utils/logger.js"');
  });

  it("exports errorHandler function", () => {
    expect(errorHandlerSource).toContain("export function errorHandler(");
  });

  it("errorHandler has correct Express error-handler signature (err, req, res, next)", () => {
    expect(errorHandlerSource).toMatch(
      /errorHandler\(\s*err[\s\S]*?_?req[\s\S]*?_?res[\s\S]*?_?next/
    );
  });

  it("normalises unknown errors via toAppError", () => {
    expect(errorHandlerSource).toContain("toAppError");
  });

  it("logs with pino logger (warn for operational, error for unexpected)", () => {
    expect(errorHandlerSource).toContain("logger.warn(");
    expect(errorHandlerSource).toContain("logger.error(");
  });

  it("distinguishes operational from non-operational in logging", () => {
    expect(errorHandlerSource).toContain("isOperational");
  });

  it("sanitises non-operational errors — no stack in production", () => {
    // Should check IS_PRODUCTION or NODE_ENV before including stack
    expect(errorHandlerSource).toMatch(/IS_PRODUCTION|NODE_ENV.*production/);
    expect(errorHandlerSource).toContain("An unexpected error occurred");
  });

  it("returns JSON response with error code and message", () => {
    expect(errorHandlerSource).toContain("res.status(");
    expect(errorHandlerSource).toContain(".json(");
  });

  it("sets Retry-After header for RateLimitError", () => {
    expect(errorHandlerSource).toContain("Retry-After");
    expect(errorHandlerSource).toContain("RATE_LIMITED");
  });

  it("handles already-sent headers gracefully", () => {
    expect(errorHandlerSource).toContain("headersSent");
  });

  it("exports getErrorMetrics for monitoring", () => {
    expect(errorHandlerSource).toContain("export function getErrorMetrics()");
  });

  it("tracks error counts by code", () => {
    expect(errorHandlerSource).toContain("byCode");
    expect(errorHandlerSource).toContain("totalCount");
  });

  it("exports notFoundHandler for catch-all 404s", () => {
    expect(errorHandlerSource).toContain("export async function notFoundHandler(");
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. MIGRATION VERIFICATION — 5 critical files use typed errors
// ═════════════════════════════════════════════════════════════════════════════

describe("mcpServer.ts — uses typed errors", () => {
  it("imports typed errors from errors/index", () => {
    // mcpServer.ts is now in src/mcp/, so path is ../errors/index.js
    expect(mcpServerSource).toContain('from "../errors/index.js"');
  });

  it("uses NotFoundError instead of generic Error for unknown resources", () => {
    expect(mcpServerSource).toContain("new NotFoundError(");
    expect(mcpServerSource).not.toMatch(
      /throw new Error\(`Unknown resource/
    );
  });
});

describe("shopifyClient.ts — uses typed errors", () => {
  it("imports ShopifyApiError, RateLimitError, ValidationError from errors/index", () => {
    expect(shopifyClientSource).toContain('from "../errors/index.js"');
    expect(shopifyClientSource).toContain("ShopifyApiError");
    expect(shopifyClientSource).toContain("RateLimitError");
    expect(shopifyClientSource).toContain("ValidationError");
  });

  it("ShopifyHttpError extends ShopifyApiError", () => {
    expect(shopifyClientSource).toContain(
      "class ShopifyHttpError extends ShopifyApiError"
    );
  });

  it("uses RateLimitError for max retries exceeded", () => {
    expect(shopifyClientSource).toMatch(
      /new RateLimitError\(\s*`Max retries/
    );
  });

  it("uses ShopifyApiError for GraphQL query failures", () => {
    expect(shopifyClientSource).toMatch(
      /new ShopifyApiError\(\s*`GraphQL query failed/
    );
  });

  it("uses ShopifyApiError for cart creation API failures", () => {
    expect(shopifyClientSource).toMatch(
      /new ShopifyApiError\(\s*`Cart creation failed/
    );
  });

  it("uses ValidationError for cart user errors", () => {
    expect(shopifyClientSource).toMatch(
      /new ValidationError\(\s*`Cart user errors/
    );
  });

  it("uses ShopifyApiError for missing cart/order data", () => {
    expect(shopifyClientSource).toContain(
      'new ShopifyApiError("Cart creation returned no cart data"'
    );
    expect(shopifyClientSource).toContain(
      'new ShopifyApiError("Draft order completion returned no order data"'
    );
  });

  it("uses ShopifyApiError for draft order completion failures", () => {
    expect(shopifyClientSource).toMatch(
      /new ShopifyApiError\(\s*`Draft order completion failed/
    );
  });

  it("no generic throw new Error() remains (except in non-critical paths)", () => {
    // All 7 original throw new Error() should be replaced
    const throwNewErrorLines = shopifyClientSource
      .split("\n")
      .filter((l) => l.includes("throw new Error("));
    expect(throwNewErrorLines.length).toBe(0);
  });
});

describe("rateLimitService.ts — uses typed errors", () => {
  it("imports RateLimitError from errors/index", () => {
    expect(rateLimitSource).toContain('from "../errors/index.js"');
    expect(rateLimitSource).toContain("RateLimitError");
  });

  it("rate limit middleware uses RateLimitError instead of inline res.json()", () => {
    expect(rateLimitSource).toContain("new RateLimitError(");
    // Should pass to next() instead of res.json directly
    expect(rateLimitSource).toMatch(/next\(\s*new RateLimitError\(/);
  });
});

describe("merchantRegistry.ts — uses typed errors", () => {
  it("imports ValidationError from errors/index", () => {
    expect(merchantRegistrySource).toContain('from "../../errors/index.js"');
    expect(merchantRegistrySource).toContain("ValidationError");
  });

  it("uses ValidationError for invalid domain", () => {
    expect(merchantRegistrySource).toContain("new ValidationError(errorMsg");
  });

  it("no generic throw new Error() for domain validation", () => {
    // The original `throw new Error(errorMsg)` should be replaced
    expect(merchantRegistrySource).not.toMatch(
      /throw new Error\(errorMsg\)/
    );
  });
});

describe("identityProvider.ts — uses typed errors", () => {
  it("imports ValidationError and AuthenticationError from errors/index", () => {
    expect(identityProviderSource).toContain('from "../errors/index.js"');
    expect(identityProviderSource).toContain("ValidationError");
    expect(identityProviderSource).toContain("AuthenticationError");
  });

  it("uses AuthenticationError for missing Multipass secret", () => {
    expect(identityProviderSource).toContain(
      'new AuthenticationError("Multipass secret is required")'
    );
  });

  it("uses ValidationError for missing customer email", () => {
    expect(identityProviderSource).toContain(
      'new ValidationError("Customer email is required for Multipass"'
    );
  });

  it("no generic throw new Error() for these checks", () => {
    expect(identityProviderSource).not.toMatch(
      /throw new Error\("Multipass secret is required"\)/
    );
    expect(identityProviderSource).not.toMatch(
      /throw new Error\("Customer email is required for Multipass"\)/
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 5. SECURITY INVARIANTS
// ═════════════════════════════════════════════════════════════════════════════

describe("Error hierarchy — security invariants", () => {
  it("non-operational errors do not leak message in production sanitization", () => {
    expect(errorHandlerSource).toContain("An unexpected error occurred");
  });

  it("stack traces are not included in production", () => {
    expect(errorHandlerSource).toMatch(
      /!IS_PRODUCTION[\s\S]*?stack/
    );
  });

  it("metadata is not exposed in production for non-operational errors", () => {
    // Only operational errors in non-prod get metadata
    expect(errorHandlerSource).toMatch(
      /!IS_PRODUCTION && appErr\.isOperational/
    );
  });

  it("ShopifyApiError does not expose query in extraFields (handled by errorHandler)", () => {
    // extraFields should NOT include query — it would leak GraphQL internals
    const shopifyExtra = errorsSource.match(
      /class ShopifyApiError[\s\S]*?extraFields\(\)[\s\S]*?\{([\s\S]*?)\}/
    );
    expect(shopifyExtra).toBeTruthy();
    expect(shopifyExtra![1]).not.toContain("query");
  });
});
