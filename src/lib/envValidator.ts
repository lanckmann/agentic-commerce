/**
 * Environment Variable Validation
 *
 * Uses Zod to validate all environment variables at startup.
 * Ensures the application has all required configuration before running.
 *
 * SECURITY: Secrets are REQUIRED in production (NODE_ENV=production).
 * In development/test, fallbacks are allowed for local development convenience.
 */

import { z } from "zod"
import { logger } from "../utils/logger.js";

/**
 * Zod schema for all environment variables
 * Defines required, optional, and default-value environment variables
 */
export const envSchema = z.object({
  // Shopify Configuration
  SHOPIFY_STORE_DOMAIN: z.string().min(1, "SHOPIFY_STORE_DOMAIN is required"),
  SHOPIFY_ACCESS_TOKEN: z.string().min(1, "SHOPIFY_ACCESS_TOKEN is required"),
  SHOPIFY_STOREFRONT_TOKEN: z
    .string()
    .min(1, "SHOPIFY_STOREFRONT_TOKEN is required"),
  SHOPIFY_API_KEY: z.string().min(1, "SHOPIFY_API_KEY is required"),
  SHOPIFY_API_SECRET: z.string().min(1, "SHOPIFY_API_SECRET is required"),

  // Redis Configuration
  REDIS_URL: z.string().url().optional(),
  REDIS_HOST: z.string().default("localhost"),
  REDIS_PORT: z.coerce.number().default(6379),
  REDIS_PASSWORD: z.string().optional(),
  REDIS_DB: z.coerce.number().default(0),
  REDIS_KEY_PREFIX: z.string().default("agentic:"),
  REDIS_TLS: z.enum(["true", "false"]).default("false"),

  // Server Configuration
  PORT: z.coerce.number().default(3000),
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  LOG_LEVEL: z
    .enum(["debug", "info", "warn", "error"])
    .default("info"),

  // API Keys
  ANTHROPIC_API_KEY: z.string().optional(),

  // OAuth Configuration
  OAUTH_ISSUER: z.string().url().optional(),
  JWT_SECRET: z.string().min(32).optional(),

  // ─── Security Secrets ───────────────────────────────────────────────────
  // These are REQUIRED in production, optional in development/test

  // PII encryption key for AES-256-GCM (used by encryptedRedisStore)
  // Generate with: openssl rand -base64 32
  PII_ENCRYPTION_KEY: z.string().optional(),
  ENCRYPTION_SECRET: z.string().optional(),

  // HMAC secret for audit log integrity verification
  // Generate with: openssl rand -base64 32
  AUDIT_HMAC_SECRET: z.string().optional(),

  // MCP API key for SSE and A2A endpoints
  MCP_API_KEY: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

let cachedEnv: Env | null = null;

/**
 * Validate and parse environment variables
 * Throws with detailed error messages if validation fails
 */
/**
 * Production-required secrets that must be set when NODE_ENV=production.
 * The app will refuse to start in production if any of these are missing.
 */
const PRODUCTION_REQUIRED_SECRETS = [
  { key: "PII_ENCRYPTION_KEY", fallbackKey: null, description: "PII encryption (AES-256-GCM)" },
  { key: "AUDIT_HMAC_SECRET", fallbackKey: null, description: "Audit log HMAC integrity" },
  { key: "SESSION_SECRET", fallbackKey: null, description: "Express session signing" },
  { key: "SHOPIFY_API_SECRET", fallbackKey: null, description: "Shopify webhook verification" },
  { key: "DATABASE_URL", fallbackKey: null, description: "PostgreSQL connection string" },
  { key: "REDIS_URL", fallbackKey: null, description: "Redis connection string" },
] as const;

/**
 * Validate that all production-required secrets are set.
 * Throws an error in production if any secret is missing.
 * Logs a warning in development/test if secrets are missing.
 */
function validateProductionSecrets(env: Record<string, string | undefined>): void {
  const nodeEnv = env.NODE_ENV || "development";
  const isProduction = nodeEnv === "production";
  const missingSecrets: string[] = [];

  for (const secret of PRODUCTION_REQUIRED_SECRETS) {
    const primaryValue = env[secret.key];
    const fallbackValue = secret.fallbackKey ? env[secret.fallbackKey] : undefined;

    if (!primaryValue && !fallbackValue) {
      missingSecrets.push(`${secret.key} (${secret.description})`);
    }
  }

  if (missingSecrets.length > 0) {
    const message = `Missing required security secrets:\n${missingSecrets.map(s => `  - ${s}`).join("\n")}`;

    if (isProduction) {
      logger.error(`[EnvValidator] FATAL: ${message}`);
      throw new Error(
        `[SECURITY] Application cannot start in production without required secrets.\n${message}\n` +
        "Generate secrets with: openssl rand -base64 32"
      );
    } else {
      logger.warn(`[EnvValidator] ${message}\nUsing development fallbacks - DO NOT USE IN PRODUCTION!`);
    }
  }
}

export function validateEnv(): Env {
  if (cachedEnv) {
    return cachedEnv;
  }

  try {
    // First, validate production-required secrets
    validateProductionSecrets(process.env as Record<string, string | undefined>);

    // Then validate the full schema
    const parsed = envSchema.parse(process.env);
    cachedEnv = parsed;
    logger.info("[EnvValidator] Environment variables validated successfully");
    return parsed;
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      const fieldErrors = error.errors.map((err: { path: (string | number)[]; message: string }) => {
        const path = err.path.join(".");
        return `  - ${path}: ${err.message}`;
      });
      const message =
        "Environment variable validation failed:\n" + fieldErrors.join("\n");
      logger.error(message);
      throw new Error(message);
    }
    throw error;
  }
}

/**
 * Check if running in production mode.
 * Use this to conditionally require secrets.
 */
export function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

/**
 * Check if running in development or test mode.
 * Use this to allow fallbacks for local development.
 */
export function isDevelopment(): boolean {
  const env = process.env.NODE_ENV;
  return env === "development" || env === "test" || !env;
}

/**
 * Get a required secret, throwing in production if not set.
 * In development, returns the fallback value with a warning.
 */
export function getRequiredSecret(
  primaryKey: string,
  fallbackKey?: string,
  devFallback?: string
): string {
  const primaryValue = process.env[primaryKey];
  if (primaryValue) return primaryValue;

  // In production, ONLY the primary key is accepted — no fallbacks
  if (isProduction()) {
    throw new Error(
      `[SECURITY] Required secret ${primaryKey} is not set. ` +
      `Application cannot run in production without this secret. ` +
      `Generate with: openssl rand -base64 32`
    );
  }

  // In development/test, allow fallback key
  const fallbackValue = fallbackKey ? process.env[fallbackKey] : undefined;
  if (fallbackValue) {
    logger.warn(
      `[EnvValidator] Using fallback ${fallbackKey} for ${primaryKey} - DO NOT USE IN PRODUCTION!`
    );
    return fallbackValue;
  }

  if (devFallback) {
    logger.warn(
      `[EnvValidator] Using development fallback for ${primaryKey} - DO NOT USE IN PRODUCTION!`
    );
    return devFallback;
  }

  throw new Error(
    `Required secret ${primaryKey} is not set and no development fallback provided.`
  );
}

/**
 * Get the validated environment variables
 * Returns the cached validated env, or validates if not yet done
 */
export function getEnv(): Env {
  if (!cachedEnv) {
    validateEnv();
  }
  return cachedEnv as Env;
}

// Export a singleton instance
export const env = getEnv();
