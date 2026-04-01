/**
 * CSRF Middleware Unit Tests
 * Tests the double-submit cookie pattern implementation
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { Request, Response, NextFunction } from "express";
import {
  csrfProtection,
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  generateCsrfToken,
  isExcludedPath,
  requiresCsrfValidation,
} from "../csrf.js";

// ─── Test Helpers ──────────────────────────────────────────────────────────

function createMockRequest(overrides: Partial<Request> = {}): Request {
  return {
    method: "GET",
    path: "/api/test",
    cookies: {},
    headers: {},
    ...overrides,
  } as Request;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function createMockResponse(): Response & { 
  _cookies: Record<string, { value: string; options: any }>;
  _json: any;
  _status: number;
} {
  const res = {
    _cookies: {} as Record<string, { value: string; options: any }>,
    _json: null as any,
    _status: 200,
    cookie: vi.fn(function(this: any, name: string, value: string, options: any) {
      this._cookies[name] = { value, options };
      return this;
    }),
    status: vi.fn(function(this: any, code: number) {
      this._status = code;
      return this;
    }),
    json: vi.fn(function(this: any, data: any) {
      this._json = data;
      return this;
    }),
  };
  return res as any;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

// ─── Unit Tests: Helper Functions ──────────────────────────────────────────

describe("CSRF Helper Functions", () => {
  describe("generateCsrfToken", () => {
    it("should generate a 64-character hex string (32 bytes)", () => {
      const token = generateCsrfToken();
      expect(token).toMatch(/^[a-f0-9]{64}$/);
    });

    it("should generate unique tokens on each call", () => {
      const tokens = new Set<string>();
      for (let i = 0; i < 100; i++) {
        tokens.add(generateCsrfToken());
      }
      expect(tokens.size).toBe(100);
    });
  });

  describe("isExcludedPath", () => {
    it("should exclude /api/webhooks paths", () => {
      expect(isExcludedPath("/api/webhooks")).toBe(true);
      expect(isExcludedPath("/api/webhooks/")).toBe(true);
      expect(isExcludedPath("/api/webhooks/shopify")).toBe(true);
      expect(isExcludedPath("/api/webhooks/billing/callback")).toBe(true);
    });

    it("should exclude /mcp paths", () => {
      expect(isExcludedPath("/mcp")).toBe(true);
      expect(isExcludedPath("/mcp/")).toBe(true);
      expect(isExcludedPath("/mcp/sse")).toBe(true);
      expect(isExcludedPath("/mcp/message")).toBe(true);
    });

    it("should exclude /a2a paths", () => {
      expect(isExcludedPath("/a2a")).toBe(true);
      expect(isExcludedPath("/a2a/")).toBe(true);
      expect(isExcludedPath("/a2a/inbox")).toBe(true);
    });

    it("should NOT exclude regular API paths", () => {
      expect(isExcludedPath("/api/dashboard/stats")).toBe(false);
      expect(isExcludedPath("/api/loyalty/config")).toBe(false);
      expect(isExcludedPath("/api/developer/keys")).toBe(false);
      expect(isExcludedPath("/api/notifications")).toBe(false);
    });

    it("should NOT exclude paths that contain but don't start with excluded patterns", () => {
      expect(isExcludedPath("/other/api/webhooks")).toBe(false);
      expect(isExcludedPath("/prefix/mcp/sse")).toBe(false);
    });
  });

  describe("requiresCsrfValidation", () => {
    it("should require validation for POST", () => {
      expect(requiresCsrfValidation("POST")).toBe(true);
      expect(requiresCsrfValidation("post")).toBe(true);
    });

    it("should require validation for PUT", () => {
      expect(requiresCsrfValidation("PUT")).toBe(true);
      expect(requiresCsrfValidation("put")).toBe(true);
    });

    it("should require validation for DELETE", () => {
      expect(requiresCsrfValidation("DELETE")).toBe(true);
      expect(requiresCsrfValidation("delete")).toBe(true);
    });

    it("should require validation for PATCH", () => {
      expect(requiresCsrfValidation("PATCH")).toBe(true);
      expect(requiresCsrfValidation("patch")).toBe(true);
    });

    it("should NOT require validation for GET", () => {
      expect(requiresCsrfValidation("GET")).toBe(false);
      expect(requiresCsrfValidation("get")).toBe(false);
    });

    it("should NOT require validation for HEAD", () => {
      expect(requiresCsrfValidation("HEAD")).toBe(false);
    });

    it("should NOT require validation for OPTIONS", () => {
      expect(requiresCsrfValidation("OPTIONS")).toBe(false);
    });
  });
});

// ─── Integration Tests: Middleware Behavior ────────────────────────────────

describe("csrfProtection Middleware", () => {
  let middleware: ReturnType<typeof csrfProtection>;
  let mockNext: NextFunction;

  beforeEach(() => {
    middleware = csrfProtection({ nodeEnv: "development" });
    mockNext = vi.fn();
  });

  describe("Cookie Generation", () => {
    it("should set CSRF cookie on GET request if not present", () => {
      const req = createMockRequest({ method: "GET", path: "/api/test" });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      expect(res.cookie).toHaveBeenCalledWith(
        CSRF_COOKIE_NAME,
        expect.any(String),
        expect.objectContaining({
          httpOnly: false,
          sameSite: "strict",
          path: "/",
        })
      );
      expect(mockNext).toHaveBeenCalled();
    });

    it("should NOT regenerate cookie if already present", () => {
      const existingToken = generateCsrfToken();
      const req = createMockRequest({
        method: "GET",
        path: "/api/test",
        cookies: { [CSRF_COOKIE_NAME]: existingToken },
      });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      expect(res.cookie).not.toHaveBeenCalled();
      expect(mockNext).toHaveBeenCalled();
    });

    it("should set secure:true in production", () => {
      const prodMiddleware = csrfProtection({ nodeEnv: "production" });
      const req = createMockRequest({ method: "GET", path: "/api/test" });
      const res = createMockResponse();

      prodMiddleware(req, res, mockNext);

      expect(res.cookie).toHaveBeenCalledWith(
        CSRF_COOKIE_NAME,
        expect.any(String),
        expect.objectContaining({ secure: true })
      );
    });

    it("should set secure:false in development", () => {
      const req = createMockRequest({ method: "GET", path: "/api/test" });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      expect(res.cookie).toHaveBeenCalledWith(
        CSRF_COOKIE_NAME,
        expect.any(String),
        expect.objectContaining({ secure: false })
      );
    });
  });

  describe("Excluded Paths", () => {
    it("should skip CSRF for /api/webhooks/*", () => {
      const req = createMockRequest({
        method: "POST",
        path: "/api/webhooks/shopify",
      });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
    });

    it("should skip CSRF for /mcp/*", () => {
      const req = createMockRequest({
        method: "POST",
        path: "/mcp/message",
      });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
    });

    it("should skip CSRF for /a2a/*", () => {
      const req = createMockRequest({
        method: "POST",
        path: "/a2a/inbox",
      });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
    });
  });

  describe("Token Validation - Missing Token", () => {
    it("should reject POST without X-CSRF-Token header (403)", () => {
      const csrfToken = generateCsrfToken();
      const req = createMockRequest({
        method: "POST",
        path: "/api/developer/keys",
        cookies: { [CSRF_COOKIE_NAME]: csrfToken },
        headers: {},
      });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res._json).toMatchObject({
        error: "CSRF token missing",
        code: "CSRF_TOKEN_MISSING",
      });
      expect(mockNext).not.toHaveBeenCalled();
    });

    it("should reject PUT without X-CSRF-Token header (403)", () => {
      const csrfToken = generateCsrfToken();
      const req = createMockRequest({
        method: "PUT",
        path: "/api/loyalty/config",
        cookies: { [CSRF_COOKIE_NAME]: csrfToken },
        headers: {},
      });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res._json.code).toBe("CSRF_TOKEN_MISSING");
      expect(mockNext).not.toHaveBeenCalled();
    });

    it("should reject DELETE without X-CSRF-Token header (403)", () => {
      const csrfToken = generateCsrfToken();
      const req = createMockRequest({
        method: "DELETE",
        path: "/api/developer/keys/123",
        cookies: { [CSRF_COOKIE_NAME]: csrfToken },
        headers: {},
      });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(mockNext).not.toHaveBeenCalled();
    });

    it("should reject PATCH without X-CSRF-Token header (403)", () => {
      const csrfToken = generateCsrfToken();
      const req = createMockRequest({
        method: "PATCH",
        path: "/api/settings",
        cookies: { [CSRF_COOKIE_NAME]: csrfToken },
        headers: {},
      });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(mockNext).not.toHaveBeenCalled();
    });
  });

  describe("Token Validation - Invalid Token", () => {
    it("should reject POST with mismatched token (403)", () => {
      const csrfToken = generateCsrfToken();
      const wrongToken = generateCsrfToken();
      const req = createMockRequest({
        method: "POST",
        path: "/api/developer/keys",
        cookies: { [CSRF_COOKIE_NAME]: csrfToken },
        headers: { [CSRF_HEADER_NAME]: wrongToken },
      });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res._json).toMatchObject({
        error: "CSRF token invalid",
        code: "CSRF_TOKEN_INVALID",
      });
      expect(mockNext).not.toHaveBeenCalled();
    });

    it("should reject with truncated token", () => {
      const csrfToken = generateCsrfToken();
      const truncatedToken = csrfToken.substring(0, 32);
      const req = createMockRequest({
        method: "POST",
        path: "/api/test",
        cookies: { [CSRF_COOKIE_NAME]: csrfToken },
        headers: { [CSRF_HEADER_NAME]: truncatedToken },
      });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res._json.code).toBe("CSRF_TOKEN_INVALID");
    });

    it("should reject with empty string token", () => {
      const csrfToken = generateCsrfToken();
      const req = createMockRequest({
        method: "POST",
        path: "/api/test",
        cookies: { [CSRF_COOKIE_NAME]: csrfToken },
        headers: { [CSRF_HEADER_NAME]: "" },
      });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      expect(res.status).toHaveBeenCalledWith(403);
    });
  });

  describe("Token Validation - Valid Token", () => {
    it("should allow POST with valid matching token", () => {
      const csrfToken = generateCsrfToken();
      const req = createMockRequest({
        method: "POST",
        path: "/api/developer/keys",
        cookies: { [CSRF_COOKIE_NAME]: csrfToken },
        headers: { [CSRF_HEADER_NAME]: csrfToken },
      });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
    });

    it("should allow PUT with valid matching token", () => {
      const csrfToken = generateCsrfToken();
      const req = createMockRequest({
        method: "PUT",
        path: "/api/loyalty/config",
        cookies: { [CSRF_COOKIE_NAME]: csrfToken },
        headers: { [CSRF_HEADER_NAME]: csrfToken },
      });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });

    it("should allow DELETE with valid matching token", () => {
      const csrfToken = generateCsrfToken();
      const req = createMockRequest({
        method: "DELETE",
        path: "/api/developer/keys/abc123",
        cookies: { [CSRF_COOKIE_NAME]: csrfToken },
        headers: { [CSRF_HEADER_NAME]: csrfToken },
      });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });

    it("should allow PATCH with valid matching token", () => {
      const csrfToken = generateCsrfToken();
      const req = createMockRequest({
        method: "PATCH",
        path: "/api/settings",
        cookies: { [CSRF_COOKIE_NAME]: csrfToken },
        headers: { [CSRF_HEADER_NAME]: csrfToken },
      });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });
  });

  describe("Safe Methods", () => {
    it("should allow GET requests without token validation", () => {
      const req = createMockRequest({ method: "GET", path: "/api/dashboard/stats" });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
    });

    it("should allow HEAD requests without token validation", () => {
      const req = createMockRequest({ method: "HEAD", path: "/api/health" });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });

    it("should allow OPTIONS requests without token validation", () => {
      const req = createMockRequest({ method: "OPTIONS", path: "/api/test" });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });
  });

  describe("Edge Cases", () => {
    it("should handle case-insensitive header names", () => {
      const csrfToken = generateCsrfToken();
      const req = createMockRequest({
        method: "POST",
        path: "/api/test",
        cookies: { [CSRF_COOKIE_NAME]: csrfToken },
        headers: { "x-csrf-token": csrfToken },
      });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });

    it("should generate and set cookie for POST if cookie missing", () => {
      const req = createMockRequest({
        method: "POST",
        path: "/api/test",
        cookies: {},
        headers: {},
      });
      const res = createMockResponse();

      middleware(req, res, mockNext);

      // Cookie should be set
      expect(res.cookie).toHaveBeenCalled();
      // But request still rejected because header doesn't match new cookie
      expect(res.status).toHaveBeenCalledWith(403);
    });
  });
});
