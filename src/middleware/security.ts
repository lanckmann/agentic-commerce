/**
 * Security Middleware Module
 * Handles CORS differentiation, injection detection, and security headers
 * Single Responsibility: Application security layer
 */

import { Request, Response, NextFunction, RequestHandler } from "express";
import cors, { CorsOptions, CorsOptionsDelegate } from "cors";
import { logger } from "../utils/logger.js";

// ─── Types ────────────────────────────────────────────────────────────────

export interface SecurityConfig {
  allowedOrigins: string[];
  nodeEnv: string;
  cspReportUri?: string;
}

export interface CorsMiddlewares {
  dashboard: RequestHandler;
  serverToServer: RequestHandler;
}

// ─── Injection Patterns ───────────────────────────────────────────────────

const SQL_INJECTION_PATTERNS = [
  /(\bUNION\b\s+(ALL\s+)?SELECT\b)/i,
  /(\bSELECT\b\s+[\w*,\s]+\bFROM\b\s+\w+)/i,
  /(\bINSERT\b\s+INTO\b\s+\w+)/i,
  /(\bUPDATE\b\s+\w+\s+SET\b)/i,
  /(\bDELETE\b\s+FROM\b\s+\w+)/i,
  /(\bDROP\b\s+(TABLE|DATABASE|INDEX)\b)/i,
  /(\b(OR|AND)\b\s*['"]?\d+['"]?\s*=\s*['"]?\d+['"]?)/i,
  /(\b(OR|AND)\b\s+['"][^'"]*['"]\s*=\s*['"][^'"]*['"])/i,
  /(--\s*$|;\s*--)/,
  /(';\s*(DROP|DELETE|INSERT|UPDATE|SELECT)\b)/i,
  /(\bWAITFOR\b\s+\bDELAY\b)/i,
  /(\bSLEEP\b\s*\(\s*\d+\s*\))/i,
  /(\bBENCHMARK\b\s*\()/i,
  /(\b(LOAD_FILE|INTO\s+OUTFILE|INTO\s+DUMPFILE)\b)/i,
  /(\/\*.*\*\/)/,
];

const XSS_PATTERNS = [
  /<script\b[^>]*>[\s\S]*?<\/script>/gi,
  /<script\b[^>]*>/gi,
  /javascript:/gi,
  /on\w+\s*=\s*["']?[^"'>\s]+/gi,
  /<iframe\b[^>]*>/gi,
  /<object\b[^>]*>/gi,
  /<embed\b[^>]*>/gi,
  /<svg\b[^>]*\bon\w+/gi,
  /(<img\b[^>]*\bonerror\s*=)/gi,
  /\beval\s*\(/gi,
  /\bdocument\s*\.\s*(cookie|write|location)/gi,
  /\bwindow\s*\.\s*location/gi,
  /&#x?[0-9a-f]+;?/gi,
  /%3C\s*script/gi,
];

// ─── Strict CORS for Dashboard ────────────────────────────────────────────

function createStrictCorsOptions(allowedOrigins: string[], nodeEnv: string): CorsOptionsDelegate {
  return (req: cors.CorsRequest, callback: (err: Error | null, options?: CorsOptions) => void) => {
    const origin = req.headers.origin;

    if (!origin) {
      logger.warn(
        { path: (req as Request).path, method: (req as Request).method },
        "[CORS:Dashboard] Request blocked - missing Origin header"
      );
      callback(new Error("Origin header required for dashboard requests"));
      return;
    }

    if (allowedOrigins.length === 0) {
      if (nodeEnv === "production") {
        logger.error("[CORS:Dashboard] No ALLOWED_ORIGINS configured in production");
        callback(new Error("CORS not configured for production"));
        return;
      }
      logger.warn("[CORS:Dashboard] No ALLOWED_ORIGINS - allowing all in dev mode");
      callback(null, createCorsResponseOptions(origin));
      return;
    }

    if (allowedOrigins.includes(origin)) {
      callback(null, createCorsResponseOptions(origin));
    } else {
      logger.warn({ origin }, "[CORS:Dashboard] Blocked unauthorized origin");
      callback(new Error(`Origin ${origin} not allowed by CORS policy`));
    }
  };
}

// ─── Permissive CORS for Server-to-Server (MCP/A2A) ───────────────────────

function createServerToServerCorsOptions(allowedOrigins: string[], nodeEnv: string): CorsOptionsDelegate {
  return (req: cors.CorsRequest, callback: (err: Error | null, options?: CorsOptions) => void) => {
    const origin = req.headers.origin;

    if (!origin) {
      callback(null, {
        origin: true,
        credentials: false,
        methods: ["GET", "POST", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization", "X-Request-Id"],
      });
      return;
    }

    if (allowedOrigins.length === 0) {
      if (nodeEnv === "production") {
        logger.error("[CORS:S2S] No ALLOWED_ORIGINS configured in production");
        callback(new Error("CORS not configured for production"));
        return;
      }
      callback(null, createCorsResponseOptions(origin, false));
      return;
    }

    if (allowedOrigins.includes(origin)) {
      callback(null, createCorsResponseOptions(origin, false));
    } else {
      logger.warn({ origin }, "[CORS:S2S] Blocked unauthorized origin");
      callback(new Error(`Origin ${origin} not allowed by CORS policy`));
    }
  };
}

function createCorsResponseOptions(origin: string, credentials = true): CorsOptions {
  return {
    origin,
    credentials,
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-Session-Id",
      "X-Shopify-Storefront-Access-Token",
      "X-Request-Id",
      "X-CSRF-Token",
    ],
  };
}

// ─── CORS Middleware Factory ──────────────────────────────────────────────

export function createCorsMiddlewares(config: SecurityConfig): CorsMiddlewares {
  const { allowedOrigins, nodeEnv } = config;

  return {
    dashboard: cors(createStrictCorsOptions(allowedOrigins, nodeEnv)),
    serverToServer: cors(createServerToServerCorsOptions(allowedOrigins, nodeEnv)),
  };
}

// ─── Default CORS (backward compatibility) ────────────────────────────────

export function createDefaultCorsMiddleware(allowedOrigins: string[], nodeEnv: string): RequestHandler {
  return cors(createServerToServerCorsOptions(allowedOrigins, nodeEnv));
}

// ─── Injection Detection Middleware ───────────────────────────────────────

function containsInjectionPattern(value: string, patterns: RegExp[]): { detected: boolean; pattern?: string } {
  for (const pattern of patterns) {
    if (pattern.test(value)) {
      return { detected: true, pattern: pattern.source.substring(0, 50) };
    }
  }
  return { detected: false };
}

function scanObjectForInjection(
  obj: unknown,
  depth = 0,
  maxDepth = 10
): { hasSqlInjection: boolean; hasXss: boolean; details?: string } {
  if (depth > maxDepth) {
    return { hasSqlInjection: false, hasXss: false };
  }

  if (typeof obj === "string") {
    const sqlCheck = containsInjectionPattern(obj, SQL_INJECTION_PATTERNS);
    const xssCheck = containsInjectionPattern(obj, XSS_PATTERNS);

    return {
      hasSqlInjection: sqlCheck.detected,
      hasXss: xssCheck.detected,
      details: sqlCheck.detected ? `SQL: ${sqlCheck.pattern}` : xssCheck.detected ? `XSS: ${xssCheck.pattern}` : undefined,
    };
  }

  if (Array.isArray(obj)) {
    for (const item of obj) {
      const result = scanObjectForInjection(item, depth + 1, maxDepth);
      if (result.hasSqlInjection || result.hasXss) {
        return result;
      }
    }
  }

  if (obj && typeof obj === "object") {
    for (const value of Object.values(obj)) {
      const result = scanObjectForInjection(value, depth + 1, maxDepth);
      if (result.hasSqlInjection || result.hasXss) {
        return result;
      }
    }
  }

  return { hasSqlInjection: false, hasXss: false };
}

export function injectionDetectionMiddleware(): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const targets = [
      { name: "query", data: req.query },
      { name: "params", data: req.params },
      { name: "body", data: req.body },
    ];

    for (const target of targets) {
      if (!target.data || Object.keys(target.data).length === 0) {
        continue;
      }

      const result = scanObjectForInjection(target.data);

      if (result.hasSqlInjection) {
        logger.warn(
          {
            path: req.path,
            method: req.method,
            target: target.name,
            details: result.details,
            ip: req.ip,
            userAgent: req.get("User-Agent"),
          },
          "[Security] SQL injection attempt detected"
        );

        res.status(400).json({
          error: "Bad Request",
          message: "Request contains invalid characters",
          code: "INJECTION_DETECTED",
        });
        return;
      }

      if (result.hasXss) {
        logger.warn(
          {
            path: req.path,
            method: req.method,
            target: target.name,
            details: result.details,
            ip: req.ip,
            userAgent: req.get("User-Agent"),
          },
          "[Security] XSS attempt detected"
        );

        res.status(400).json({
          error: "Bad Request",
          message: "Request contains invalid characters",
          code: "XSS_DETECTED",
        });
        return;
      }
    }

    next();
  };
}

// ─── Security Headers Middleware ──────────────────────────────────────────

export function securityHeadersMiddleware(): RequestHandler {
  return (_req: Request, res: Response, next: NextFunction): void => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    res.setHeader("X-XSS-Protection", "1; mode=block");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  };
}

// ─── CSP Configuration with Report URI ────────────────────────────────────

export interface CSPConfig {
  reportUri?: string;
  reportOnly?: boolean;
}

export function createHelmetConfig(cspConfig: CSPConfig = {}) {
  const directives: Record<string, string[] | null> = {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    imgSrc: ["'self'", "data:", "https://cdn.shopify.com"],
    connectSrc: ["'self'", "https://*.myshopify.com"],
    fontSrc: ["'self'", "https://cdn.shopify.com"],
    frameAncestors: ["https://admin.shopify.com", "https://*.myshopify.com"],
    formAction: ["'self'"],
    baseUri: ["'self'"],
    objectSrc: ["'none'"],
    upgradeInsecureRequests: [],
  };

  if (cspConfig.reportUri) {
    directives.reportUri = [cspConfig.reportUri];
  }

  return {
    contentSecurityPolicy: {
      directives,
      reportOnly: cspConfig.reportOnly ?? false,
    },
    frameguard: false,
    referrerPolicy: { policy: "strict-origin-when-cross-origin" as const },
    permissionsPolicy: {
      features: {
        camera: [],
        microphone: [],
        geolocation: [],
      },
    },
  };
}

// ─── Route-Specific CORS Application ──────────────────────────────────────

export function applyRouteCors(
  app: { use: (path: string, handler: RequestHandler) => void },
  corsMiddlewares: CorsMiddlewares
): void {
  app.use("/api/dashboard", corsMiddlewares.dashboard);
  app.use("/api/admin", corsMiddlewares.dashboard);
  app.use("/api/auth", corsMiddlewares.dashboard);
  app.use("/api/billing", corsMiddlewares.dashboard);
  app.use("/api/webhooks", corsMiddlewares.dashboard);

  app.use("/mcp", corsMiddlewares.serverToServer);
  app.use("/a2a", corsMiddlewares.serverToServer);
  app.use("/feeds", corsMiddlewares.serverToServer);
  app.use("/.well-known", corsMiddlewares.serverToServer);
}
