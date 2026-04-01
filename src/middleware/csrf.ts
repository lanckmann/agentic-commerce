/**
 * CSRF Protection Middleware
 * Implements the double-submit cookie pattern for SPA compatibility
 * 
 * Security model:
 * - Sets a __csrf cookie (HttpOnly: false so JS can read it, SameSite: Strict, Secure in prod)
 * - Validates that POST/PUT/DELETE/PATCH requests include X-CSRF-Token header matching the cookie
 * - Excludes webhook and MCP endpoints that use HMAC/API key authentication
 */

import { Request, Response, NextFunction, RequestHandler } from "express";
import crypto from "crypto";

// ─── Configuration ─────────────────────────────────────────────────────────

const CSRF_COOKIE_NAME = "__csrf";
const CSRF_HEADER_NAME = "x-csrf-token";
const CSRF_TOKEN_LENGTH = 32; // 256 bits of entropy

// Routes excluded from CSRF protection (use HMAC or API key auth)
const EXCLUDED_PATHS = [
  /^\/api\/webhooks(\/|$)/,   // Shopify webhooks use HMAC verification
  /^\/mcp(\/|$)/,              // MCP endpoints use API key authentication
  /^\/a2a(\/|$)/,              // A2A endpoints use their own auth
];

// Methods that require CSRF validation
const PROTECTED_METHODS = ["POST", "PUT", "DELETE", "PATCH"];

// ─── Token Generation ──────────────────────────────────────────────────────

/**
 * Generate a cryptographically secure random CSRF token
 */
function generateCsrfToken(): string {
  return crypto.randomBytes(CSRF_TOKEN_LENGTH).toString("hex");
}

// ─── Path Checking ─────────────────────────────────────────────────────────

/**
 * Check if a path should be excluded from CSRF protection
 */
function isExcludedPath(path: string): boolean {
  return EXCLUDED_PATHS.some((pattern) => pattern.test(path));
}

/**
 * Check if request method requires CSRF validation
 */
function requiresCsrfValidation(method: string): boolean {
  return PROTECTED_METHODS.includes(method.toUpperCase());
}

// ─── Cookie Helpers ────────────────────────────────────────────────────────

/**
 * Get CSRF token from request cookie
 */
function getCsrfTokenFromCookie(req: Request): string | undefined {
  return req.cookies?.[CSRF_COOKIE_NAME];
}

/**
 * Get CSRF token from request header
 */
function getCsrfTokenFromHeader(req: Request): string | undefined {
  const headerValue = req.headers[CSRF_HEADER_NAME];
  return typeof headerValue === "string" ? headerValue : undefined;
}

/**
 * Set CSRF cookie on response
 */
function setCsrfCookie(res: Response, token: string, isProduction: boolean): void {
  res.cookie(CSRF_COOKIE_NAME, token, {
    httpOnly: false,        // Must be false so frontend JS can read it
    sameSite: "strict",     // Strict to prevent cross-site requests
    secure: isProduction,   // HTTPS only in production
    path: "/",              // Available for all paths
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
  });
}

// ─── Timing-Safe Comparison ────────────────────────────────────────────────

/**
 * Compare two strings in constant time to prevent timing attacks
 */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  
  return crypto.timingSafeEqual(bufA, bufB);
}

// ─── Middleware Factory ────────────────────────────────────────────────────

export interface CsrfMiddlewareOptions {
  /** Override NODE_ENV for testing */
  nodeEnv?: string;
}

/**
 * Create CSRF protection middleware
 * 
 * Usage:
 * ```ts
 * import { csrfProtection } from "./middleware/csrf.js";
 * app.use(csrfProtection());
 * ```
 */
export function csrfProtection(options: CsrfMiddlewareOptions = {}): RequestHandler {
  const isProduction = (options.nodeEnv ?? process.env.NODE_ENV) === "production";

  return (req: Request, res: Response, next: NextFunction): void => {
    const path = req.path;

    // Skip CSRF for excluded paths
    if (isExcludedPath(path)) {
      next();
      return;
    }

    // Ensure CSRF cookie exists (for all requests, so SPA can read it)
    let csrfToken = getCsrfTokenFromCookie(req);
    
    if (!csrfToken) {
      csrfToken = generateCsrfToken();
      setCsrfCookie(res, csrfToken, isProduction);
    }

    // For safe methods (GET, HEAD, OPTIONS), just ensure cookie is set
    if (!requiresCsrfValidation(req.method)) {
      next();
      return;
    }

    // For state-changing methods, validate the token
    const headerToken = getCsrfTokenFromHeader(req);

    if (!headerToken) {
      res.status(403).json({
        error: "CSRF token missing",
        code: "CSRF_TOKEN_MISSING",
        message: "Request must include X-CSRF-Token header",
      });
      return;
    }

    if (!timingSafeEqual(csrfToken, headerToken)) {
      res.status(403).json({
        error: "CSRF token invalid",
        code: "CSRF_TOKEN_INVALID",
        message: "X-CSRF-Token header does not match cookie",
      });
      return;
    }

    // Token is valid, proceed
    next();
  };
}

// ─── Utility Exports ───────────────────────────────────────────────────────

export {
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  EXCLUDED_PATHS,
  PROTECTED_METHODS,
  generateCsrfToken,
  isExcludedPath,
  requiresCsrfValidation,
};
