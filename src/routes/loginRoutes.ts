/**
 * Login Routes Module
 * 
 * Handles merchant authentication flow for Shopify OAuth 2.0 + PKCE.
 * Provides endpoints for the /login page to validate shop domains,
 * retrieve pending auth sessions, and initiate Shopify authentication.
 */

import { Express, Request, Response } from "express";
import express from "express";
import crypto from "crypto";
import rateLimit from "express-rate-limit";

import { logger } from "../utils/logger.js";
import { validate } from "../schemas/api.schemas.js";
import {
  LoginRequestSchema,
  OAuthSessionQuerySchema,
  validateShopDomain,
  LoginSessionResponse,
  LoginErrorResponse,
} from "../schemas/auth.schemas.js";
import { RedisStore } from "../cache/redisClient.js";
import type { PendingAuthSession } from "../auth/identityProvider.js";

// ── Rate Limiters ──────────────────────────────────────────────────────

const loginRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  message: {
    error: "rate_limit_exceeded",
    error_description: "Too many login attempts, please try again later",
    error_code: "RATE_LIMIT_EXCEEDED",
  } as LoginErrorResponse,
  standardHeaders: true,
  legacyHeaders: false,
});

const domainValidationLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: {
    error: "rate_limit_exceeded",
    error_description: "Too many validation requests, please slow down",
    error_code: "RATE_LIMIT_EXCEEDED",
  } as LoginErrorResponse,
  standardHeaders: true,
  legacyHeaders: false,
});

// ── Redis Store for Pending Auth Sessions ──────────────────────────────

const pendingAuthSessionStore = new RedisStore<PendingAuthSession>("oauth:pending", 600);

// ── Helper Functions ──────────────────────────────────────────────────

function generatePKCE(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");
  return { codeVerifier, codeChallenge };
}

function generateState(): string {
  return crypto.randomBytes(32).toString("base64url");
}

// ── Setup Login Routes ────────────────────────────────────────────────

export function setupLoginRoutes(app: Express): void {
  // ── GET /api/login/session ────────────────────────────────────────────
  // Retrieves the pending auth session for the login page
  app.get(
    "/api/login/session",
    loginRateLimiter,
    validate({ query: OAuthSessionQuerySchema }),
    async (req: Request, res: Response) => {
      try {
        const { auth_session } = req.query as { auth_session: string };

        const session = await pendingAuthSessionStore.get(auth_session);

        if (!session) {
          const errorResponse: LoginErrorResponse = {
            error: "session_not_found",
            error_description: "Authorization session not found or expired. Please start the authentication flow again.",
            error_code: "SESSION_NOT_FOUND",
          };
          res.status(404).json(errorResponse);
          return;
        }

        // Check if session has expired (10 minutes TTL)
        const sessionAge = Date.now() - session.createdAt;
        if (sessionAge > 10 * 60 * 1000) {
          await pendingAuthSessionStore.delete(auth_session);
          const errorResponse: LoginErrorResponse = {
            error: "session_expired",
            error_description: "Authorization session has expired. Please start the authentication flow again.",
            error_code: "SESSION_EXPIRED",
          };
          res.status(410).json(errorResponse);
          return;
        }

        const response: LoginSessionResponse = {
          session_id: session.sessionId,
          shop: "", // Will be populated by merchant during login
          redirect_uri: session.redirectUri,
          scope: session.scope,
          state: session.state,
          code_challenge: session.codeChallenge,
          expires_at: new Date(session.createdAt + 10 * 60 * 1000).toISOString(),
        };

        res.json(response);
      } catch (error) {
        logger.error({ error }, "[Login] Failed to retrieve auth session");
        const errorResponse: LoginErrorResponse = {
          error: "internal_error",
          error_description: "Failed to retrieve authorization session",
          error_code: "INTERNAL_ERROR",
        };
        res.status(500).json(errorResponse);
      }
    }
  );

  // ── POST /api/login/validate-domain ────────────────────────────────────
  // Validates a Shopify domain format
  app.post(
    "/api/login/validate-domain",
    domainValidationLimiter,
    express.json({ limit: "1kb" }),
    (req: Request, res: Response) => {
      try {
        const { shop } = req.body;

        if (!shop || typeof shop !== "string") {
          res.status(400).json({
            valid: false,
            error: "Shop domain is required",
          });
          return;
        }

        const validation = validateShopDomain(shop);

        res.json({
          valid: validation.valid,
          error: validation.error,
          normalized: validation.valid ? shop.toLowerCase() : undefined,
        });
      } catch (error) {
        logger.error({ error }, "[Login] Domain validation error");
        res.status(500).json({
          valid: false,
          error: "Validation failed",
        });
      }
    }
  );

  // ── POST /api/login/initiate ────────────────────────────────────────────
  // Initiates the Shopify OAuth flow for a merchant
  app.post(
    "/api/login/initiate",
    loginRateLimiter,
    express.json({ limit: "10kb" }),
    validate({ body: LoginRequestSchema }),
    async (req: Request, res: Response) => {
      try {
        const { shop, auth_session } = req.body;

        // Validate domain format
        const domainValidation = validateShopDomain(shop);
        if (!domainValidation.valid) {
          const errorResponse: LoginErrorResponse = {
            error: "invalid_domain",
            error_description: domainValidation.error || "Invalid Shopify domain format",
            error_code: "INVALID_DOMAIN",
          };
          res.status(400).json(errorResponse);
          return;
        }

        // Retrieve pending auth session
        const session = await pendingAuthSessionStore.get(auth_session);

        if (!session) {
          const errorResponse: LoginErrorResponse = {
            error: "session_not_found",
            error_description: "Authorization session not found or expired",
            error_code: "SESSION_NOT_FOUND",
          };
          res.status(404).json(errorResponse);
          return;
        }

        // Check session expiry
        const sessionAge = Date.now() - session.createdAt;
        if (sessionAge > 10 * 60 * 1000) {
          await pendingAuthSessionStore.delete(auth_session);
          const errorResponse: LoginErrorResponse = {
            error: "session_expired",
            error_description: "Authorization session has expired",
            error_code: "SESSION_EXPIRED",
          };
          res.status(410).json(errorResponse);
          return;
        }

        // Build Shopify OAuth authorization URL
        const shopifyClientId = process.env.SHOPIFY_API_KEY;
        const appUrl = process.env.APP_URL || process.env.HOST || "http://localhost:3000";
        
        if (!shopifyClientId) {
          logger.error("[Login] SHOPIFY_API_KEY not configured");
          const errorResponse: LoginErrorResponse = {
            error: "internal_error",
            error_description: "OAuth configuration error",
            error_code: "INTERNAL_ERROR",
          };
          res.status(500).json(errorResponse);
          return;
        }

        // Generate PKCE values if not present in session
        const pkce = session.codeChallenge
          ? { codeChallenge: session.codeChallenge }
          : generatePKCE();

        // Generate or use existing state
        const state = session.state || generateState();

        // Store the shop domain in the session for later verification
        const updatedSession: PendingAuthSession = {
          ...session,
          state,
          codeChallenge: pkce.codeChallenge,
          codeChallengeMethod: "S256",
        };
        await pendingAuthSessionStore.set(auth_session, updatedSession);

        // Build Shopify authorization URL
        // Using Shopify's OAuth 2.0 endpoint for embedded apps
        const normalizedShop = shop.toLowerCase();
        const shopifyAuthUrl = new URL(`https://${normalizedShop}/admin/oauth/authorize`);
        shopifyAuthUrl.searchParams.set("client_id", shopifyClientId);
        shopifyAuthUrl.searchParams.set("scope", session.scope);
        shopifyAuthUrl.searchParams.set("redirect_uri", `${appUrl}/auth/callback`);
        shopifyAuthUrl.searchParams.set("state", `${auth_session}:${state}`);

        logger.info({ shop: normalizedShop, session_id: auth_session }, "[Login] Initiating Shopify OAuth flow");

        res.json({
          success: true,
          authorization_url: shopifyAuthUrl.toString(),
          shop: normalizedShop,
          session_id: auth_session,
          state,
        });
      } catch (error) {
        logger.error({ error }, "[Login] Failed to initiate login");
        const errorResponse: LoginErrorResponse = {
          error: "internal_error",
          error_description: "Failed to initiate authentication",
          error_code: "INTERNAL_ERROR",
        };
        res.status(500).json(errorResponse);
      }
    }
  );

  // ── GET /login ────────────────────────────────────────────────────────
  // Serves the login page (SPA redirect)
  app.get("/login", (req: Request, res: Response) => {
    const authSession = req.query.auth_session;
    
    if (!authSession) {
      // Redirect to home or error page if no session
      res.redirect("/");
      return;
    }

    // For SPA: serve the index.html and let the frontend router handle it
    // The frontend will read the auth_session from the URL
    res.redirect(`/?login=true&auth_session=${authSession}`);
  });

  logger.info({
    endpoints: [
      "GET /api/login/session",
      "POST /api/login/validate-domain",
      "POST /api/login/initiate",
      "GET /login",
    ],
  }, "[Login] Login routes registered");
}
