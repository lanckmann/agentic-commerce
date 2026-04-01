/**
 * Security Middleware Tests
 * Tests for CORS differentiation, injection detection, and security headers
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { Request, Response, NextFunction } from "express";
import {
  createCorsMiddlewares,
  injectionDetectionMiddleware,
  securityHeadersMiddleware,
  createHelmetConfig,
} from "../security.js";

// Mock logger
vi.mock("../../utils/logger.js", () => ({
  logger: {
    warn: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

describe("Security Middleware", () => {
  describe("createCorsMiddlewares", () => {
    const config = {
      allowedOrigins: ["https://example.com", "https://admin.example.com"],
      nodeEnv: "production",
    };

    it("should create both dashboard and serverToServer middlewares", () => {
      const middlewares = createCorsMiddlewares(config);

      expect(middlewares).toHaveProperty("dashboard");
      expect(middlewares).toHaveProperty("serverToServer");
      expect(typeof middlewares.dashboard).toBe("function");
      expect(typeof middlewares.serverToServer).toBe("function");
    });
  });

  describe("injectionDetectionMiddleware", () => {
    let mockReq: Partial<Request>;
    let mockRes: Partial<Response>;
    let mockNext: NextFunction;
    let jsonMock: ReturnType<typeof vi.fn>;
    let statusMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      jsonMock = vi.fn();
      statusMock = vi.fn().mockReturnValue({ json: jsonMock });

      mockReq = {
        query: {},
        params: {},
        body: {},
        path: "/test",
        method: "POST",
        ip: "127.0.0.1",
        get: vi.fn().mockReturnValue("test-user-agent"),
      };

      mockRes = {
        status: statusMock as unknown as Response["status"],
        json: jsonMock as unknown as Response["json"],
      };

      mockNext = vi.fn();
    });

    it("should call next() for clean requests", () => {
      mockReq.body = { name: "John Doe", email: "john@example.com" };

      const middleware = injectionDetectionMiddleware();
      middleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect(statusMock).not.toHaveBeenCalled();
    });

    it("should block SQL injection in query params", () => {
      mockReq.query = { search: "'; DROP TABLE users; --" };

      const middleware = injectionDetectionMiddleware();
      middleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).not.toHaveBeenCalled();
      expect(statusMock).toHaveBeenCalledWith(400);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          error: "Bad Request",
          code: "INJECTION_DETECTED",
        })
      );
    });

    it("should block SQL injection with UNION SELECT", () => {
      mockReq.query = { id: "1 UNION SELECT * FROM users" };

      const middleware = injectionDetectionMiddleware();
      middleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).not.toHaveBeenCalled();
      expect(statusMock).toHaveBeenCalledWith(400);
    });

    it("should block XSS in body", () => {
      mockReq.body = { comment: "<script>alert('xss')</script>" };

      const middleware = injectionDetectionMiddleware();
      middleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).not.toHaveBeenCalled();
      expect(statusMock).toHaveBeenCalledWith(400);
      expect(jsonMock).toHaveBeenCalledWith(
        expect.objectContaining({
          code: "XSS_DETECTED",
        })
      );
    });

    it("should block javascript: URLs", () => {
      mockReq.body = { url: "javascript:alert(1)" };

      const middleware = injectionDetectionMiddleware();
      middleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).not.toHaveBeenCalled();
      expect(statusMock).toHaveBeenCalledWith(400);
    });

    it("should block event handler injection", () => {
      mockReq.body = { img: '<img src="x" onerror="alert(1)">' };

      const middleware = injectionDetectionMiddleware();
      middleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).not.toHaveBeenCalled();
      expect(statusMock).toHaveBeenCalledWith(400);
    });

    it("should scan nested objects", () => {
      mockReq.body = {
        user: {
          profile: {
            bio: "<script>evil()</script>",
          },
        },
      };

      const middleware = injectionDetectionMiddleware();
      middleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).not.toHaveBeenCalled();
      expect(statusMock).toHaveBeenCalledWith(400);
    });

    it("should scan arrays", () => {
      mockReq.body = {
        tags: ["normal", "SELECT * FROM users", "another"],
      };

      const middleware = injectionDetectionMiddleware();
      middleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).not.toHaveBeenCalled();
      expect(statusMock).toHaveBeenCalledWith(400);
    });

    it("should allow legitimate business content", () => {
      mockReq.body = {
        description: "Our selection of products is excellent",
        message: "Drop us a line anytime for updates",
        note: "Please choose your favorite items and proceed to checkout",
      };

      const middleware = injectionDetectionMiddleware();
      middleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });

    it("should handle empty body gracefully", () => {
      mockReq.body = {};
      mockReq.query = {};
      mockReq.params = {};

      const middleware = injectionDetectionMiddleware();
      middleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });
  });

  describe("securityHeadersMiddleware", () => {
    let mockReq: Partial<Request>;
    let mockRes: Partial<Response>;
    let mockNext: NextFunction;
    let setHeaderMock: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      setHeaderMock = vi.fn();
      mockReq = {};
      mockRes = {
        setHeader: setHeaderMock as unknown as Response["setHeader"],
      };
      mockNext = vi.fn();
    });

    it("should set X-Content-Type-Options header", () => {
      const middleware = securityHeadersMiddleware();
      middleware(mockReq as Request, mockRes as Response, mockNext);

      expect(setHeaderMock).toHaveBeenCalledWith("X-Content-Type-Options", "nosniff");
    });

    it("should set X-Frame-Options header", () => {
      const middleware = securityHeadersMiddleware();
      middleware(mockReq as Request, mockRes as Response, mockNext);

      expect(setHeaderMock).toHaveBeenCalledWith("X-Frame-Options", "SAMEORIGIN");
    });

    it("should set X-XSS-Protection header", () => {
      const middleware = securityHeadersMiddleware();
      middleware(mockReq as Request, mockRes as Response, mockNext);

      expect(setHeaderMock).toHaveBeenCalledWith("X-XSS-Protection", "1; mode=block");
    });

    it("should set Referrer-Policy header", () => {
      const middleware = securityHeadersMiddleware();
      middleware(mockReq as Request, mockRes as Response, mockNext);

      expect(setHeaderMock).toHaveBeenCalledWith("Referrer-Policy", "strict-origin-when-cross-origin");
    });

    it("should call next()", () => {
      const middleware = securityHeadersMiddleware();
      middleware(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });
  });

  describe("createHelmetConfig", () => {
    it("should return valid helmet configuration", () => {
      const config = createHelmetConfig();

      expect(config).toHaveProperty("contentSecurityPolicy");
      expect(config).toHaveProperty("frameguard");
      expect(config).toHaveProperty("referrerPolicy");
      expect(config).toHaveProperty("permissionsPolicy");
    });

    it("should include default CSP directives", () => {
      const config = createHelmetConfig();
      const directives = config.contentSecurityPolicy.directives;

      expect(directives.defaultSrc).toContain("'self'");
      expect(directives.scriptSrc).toContain("'self'");
      expect(directives.objectSrc).toContain("'none'");
    });

    it("should add reportUri when provided", () => {
      const config = createHelmetConfig({ reportUri: "https://example.com/csp-report" });
      const directives = config.contentSecurityPolicy.directives;

      expect(directives.reportUri).toContain("https://example.com/csp-report");
    });

    it("should not include reportUri when not provided", () => {
      const config = createHelmetConfig();
      const directives = config.contentSecurityPolicy.directives;

      expect(directives.reportUri).toBeUndefined();
    });

    it("should set reportOnly based on config", () => {
      const reportOnlyConfig = createHelmetConfig({ reportOnly: true });
      const enforceConfig = createHelmetConfig({ reportOnly: false });

      expect(reportOnlyConfig.contentSecurityPolicy.reportOnly).toBe(true);
      expect(enforceConfig.contentSecurityPolicy.reportOnly).toBe(false);
    });

    it("should include Shopify CDN in imgSrc and fontSrc", () => {
      const config = createHelmetConfig();
      const directives = config.contentSecurityPolicy.directives;

      expect(directives.imgSrc).toContain("https://cdn.shopify.com");
      expect(directives.fontSrc).toContain("https://cdn.shopify.com");
    });

    it("should allow Shopify frame ancestors", () => {
      const config = createHelmetConfig();
      const directives = config.contentSecurityPolicy.directives;

      expect(directives.frameAncestors).toContain("https://admin.shopify.com");
      expect(directives.frameAncestors).toContain("https://*.myshopify.com");
    });
  });
});
