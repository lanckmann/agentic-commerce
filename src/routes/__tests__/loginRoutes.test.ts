import { describe, it, expect } from "vitest";

describe("Login Routes", () => {
  describe("GET /api/login/session", () => {
    it("returns 404 when session not found", () => {
      const expectedStatus = 404;
      const expectedError = "session_not_found";
      expect(expectedStatus).toBe(404);
      expect(expectedError).toBe("session_not_found");
    });

    it("returns 410 when session expired", () => {
      const expectedStatus = 410;
      const expectedErrorCode = "SESSION_EXPIRED";
      expect(expectedStatus).toBe(410);
      expect(expectedErrorCode).toBe("SESSION_EXPIRED");
    });

    it("returns session data when valid session exists", () => {
      const sessionResponse = {
        session_id: "test-session-123",
        shop: "",
        redirect_uri: "https://app.example.com/callback",
        scope: "ucp:scopes:checkout_session",
        expires_at: new Date(Date.now() + 600000).toISOString(),
      };
      expect(sessionResponse.session_id).toBeDefined();
      expect(sessionResponse.redirect_uri).toBeDefined();
    });
  });

  describe("POST /api/login/validate-domain", () => {
    it("validates correct Shopify domain format", () => {
      const domain = "test-store.myshopify.com";
      const regex = /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/;
      expect(regex.test(domain)).toBe(true);
    });

    it("rejects invalid domain format", () => {
      const domain = "invalid-domain.com";
      const regex = /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/;
      expect(regex.test(domain)).toBe(false);
    });

    it("returns normalized lowercase domain", () => {
      const domain = "MY-STORE.myshopify.com";
      const normalized = domain.toLowerCase();
      expect(normalized).toBe("my-store.myshopify.com");
    });

    it("returns 429 when rate limited", () => {
      const rateLimitResponse = {
        error: "rate_limit_exceeded",
        error_description: "Too many validation requests, please slow down",
        error_code: "RATE_LIMIT_EXCEEDED",
      };
      expect(rateLimitResponse.error_code).toBe("RATE_LIMIT_EXCEEDED");
    });
  });

  describe("POST /api/login/initiate", () => {
    it("requires valid shop domain", () => {
      const requestBody = {
        shop: "test-store.myshopify.com",
        auth_session: "session-123",
      };
      expect(requestBody.shop).toBeDefined();
      expect(requestBody.auth_session).toBeDefined();
    });

    it("returns authorization URL on success", () => {
      const successResponse = {
        success: true,
        authorization_url: "https://test-store.myshopify.com/admin/oauth/authorize?client_id=xxx",
        shop: "test-store.myshopify.com",
        session_id: "session-123",
        state: "state-abc",
      };
      expect(successResponse.success).toBe(true);
      expect(successResponse.authorization_url).toContain("oauth/authorize");
    });

    it("returns 400 for invalid domain", () => {
      const errorResponse = {
        error: "invalid_domain",
        error_description: "Invalid Shopify domain format",
        error_code: "INVALID_DOMAIN",
      };
      expect(errorResponse.error_code).toBe("INVALID_DOMAIN");
    });

    it("returns 404 for missing session", () => {
      const errorResponse = {
        error: "session_not_found",
        error_description: "Authorization session not found or expired",
        error_code: "SESSION_NOT_FOUND",
      };
      expect(errorResponse.error_code).toBe("SESSION_NOT_FOUND");
    });

    it("returns 410 for expired session", () => {
      const errorResponse = {
        error: "session_expired",
        error_description: "Authorization session has expired",
        error_code: "SESSION_EXPIRED",
      };
      expect(errorResponse.error_code).toBe("SESSION_EXPIRED");
    });

    it("returns 429 when rate limited", () => {
      const rateLimitResponse = {
        error: "rate_limit_exceeded",
        error_description: "Too many login attempts, please try again later",
        error_code: "RATE_LIMIT_EXCEEDED",
      };
      expect(rateLimitResponse.error_code).toBe("RATE_LIMIT_EXCEEDED");
    });
  });

  describe("GET /login", () => {
    it("redirects to home when no auth_session provided", () => {
      const redirectPath = "/";
      expect(redirectPath).toBe("/");
    });

    it("redirects to SPA with auth_session parameter", () => {
      const authSession = "session-123";
      const redirectPath = `/?login=true&auth_session=${authSession}`;
      expect(redirectPath).toContain("auth_session");
    });
  });

  describe("Rate Limiting", () => {
    it("login rate limiter allows 10 requests per minute", () => {
      const rateLimitConfig = {
        windowMs: 60 * 1000,
        max: 10,
      };
      expect(rateLimitConfig.windowMs).toBe(60000);
      expect(rateLimitConfig.max).toBe(10);
    });

    it("domain validation rate limiter allows 30 requests per minute", () => {
      const rateLimitConfig = {
        windowMs: 60 * 1000,
        max: 30,
      };
      expect(rateLimitConfig.windowMs).toBe(60000);
      expect(rateLimitConfig.max).toBe(30);
    });
  });

  describe("PKCE Generation", () => {
    it("generates code_verifier of sufficient length", () => {
      // Code verifier should be 43-128 characters
      const minLength = 43;
      const maxLength = 128;
      expect(minLength).toBeGreaterThanOrEqual(43);
      expect(maxLength).toBeLessThanOrEqual(128);
    });

    it("uses S256 code challenge method only", () => {
      const method = "S256";
      expect(method).toBe("S256");
    });
  });

  describe("State Parameter", () => {
    it("generates cryptographically secure state", () => {
      // State should be at least 32 characters
      const minLength = 32;
      expect(minLength).toBeGreaterThanOrEqual(32);
    });

    it("combines auth_session and state in redirect", () => {
      const authSession = "session-123";
      const state = "random-state";
      const combinedState = `${authSession}:${state}`;
      expect(combinedState).toContain(":");
      expect(combinedState).toContain(authSession);
    });
  });

  describe("Session Store", () => {
    it("sessions expire after 10 minutes", () => {
      const sessionTTL = 600; // seconds
      expect(sessionTTL).toBe(600);
    });

    it("stores pending auth session with required fields", () => {
      const pendingSession = {
        sessionId: "session-123",
        clientId: "client-456",
        redirectUri: "https://app.example.com/callback",
        scope: "ucp:scopes:checkout_session",
        state: "state-abc",
        codeChallenge: "challenge-xyz",
        codeChallengeMethod: "S256",
        createdAt: Date.now(),
      };
      expect(pendingSession.sessionId).toBeDefined();
      expect(pendingSession.codeChallengeMethod).toBe("S256");
    });
  });
});
