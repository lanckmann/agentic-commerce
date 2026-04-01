/**
 * Express Application Configuration Module
 * Handles Express app setup: middlewares, CORS, Helmet, body parsing, rate limiting
 * Single Responsibility: HTTP layer configuration
 */

import express, { Express } from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import cookieParser from "cookie-parser";

import { httpLogger } from "./utils/logger.js";
import { requestTracing } from "./middleware/tracing.js";
import { csrfProtection } from "./middleware/csrf.js";
import {
  createCorsMiddlewares,
  createDefaultCorsMiddleware,
  injectionDetectionMiddleware,
  securityHeadersMiddleware,
  createHelmetConfig,
  CorsMiddlewares,
  SecurityConfig,
} from "./middleware/security.js";

// ─── Types ────────────────────────────────────────────────────────────────

export interface AppConfig {
  allowedOrigins?: string[];
  nodeEnv?: string;
  cspReportUri?: string;
}

export interface RateLimiters {
  auth: ReturnType<typeof rateLimit>;
  mcp: ReturnType<typeof rateLimit>;
}

// ─── Security Configuration ──────────────────────────────────────────────

function createSecurityConfig(allowedOrigins: string[], nodeEnv: string, cspReportUri?: string): SecurityConfig {
  return {
    allowedOrigins,
    nodeEnv,
    cspReportUri,
  };
}

// ─── Rate Limiters ────────────────────────────────────────────────────────

export function createRateLimiters(): RateLimiters {
  const auth = rateLimit({
    windowMs: 60 * 1000,
    max: 10,
    message: { error: "Too many authentication requests, please try again later" },
    standardHeaders: true,
    legacyHeaders: false,
  });

  const mcp = rateLimit({
    windowMs: 60 * 1000,
    max: 100,
    message: { error: "Too many requests, please try again later" },
    standardHeaders: true,
    legacyHeaders: false,
  });

  return { auth, mcp };
}

// ─── Express App Factory ──────────────────────────────────────────────────

export interface ExpressAppResult {
  app: Express;
  corsMiddlewares: CorsMiddlewares;
}

export function createExpressApp(config: AppConfig = {}): Express {
  const app = express();
  const nodeEnv = config.nodeEnv ?? process.env.NODE_ENV ?? "development";
  const cspReportUri = config.cspReportUri ?? process.env.CSP_REPORT_URI;

  const allowedOrigins = config.allowedOrigins ?? (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  const securityConfig = createSecurityConfig(allowedOrigins, nodeEnv, cspReportUri);

  // Security middlewares - Helmet with CSP report-uri
  app.use(helmet(createHelmetConfig({ reportUri: cspReportUri })));

  // Additional security headers (X-Content-Type-Options: nosniff is explicit)
  app.use(securityHeadersMiddleware());

  // Request tracing and logging
  app.use(requestTracing());
  app.use(httpLogger);

  // Default CORS (permissive for server-to-server, routes override as needed)
  // Route-specific CORS should be applied in routes/index.ts
  app.use(createDefaultCorsMiddleware(allowedOrigins, nodeEnv));

  // Injection detection middleware (basic protection until WAF is configured)
  app.use(injectionDetectionMiddleware());

  // Cookie parser (required for CSRF)
  app.use(cookieParser());

  // CSRF protection (double-submit cookie pattern)
  app.use(csrfProtection({ nodeEnv }));

  // Store CORS middlewares for route-specific application
  const corsMiddlewares = createCorsMiddlewares(securityConfig);
  (app as Express & { _corsMiddlewares?: CorsMiddlewares })._corsMiddlewares = corsMiddlewares;

  return app;
}

export function getCorsMiddlewares(app: Express): CorsMiddlewares {
  return (app as Express & { _corsMiddlewares?: CorsMiddlewares })._corsMiddlewares!;
}

export { express };
