/**
 * Prisma Client Singleton
 * 
 * Ensures a single PrismaClient instance is used across the application.
 * Handles connection pooling and graceful shutdown.
 */

import { PrismaClient } from "@prisma/client";
import { logger } from "../utils/logger.js";

declare global {
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

// Configurable slow query threshold (default: 100ms)
const SLOW_QUERY_THRESHOLD_MS = parseInt(process.env.PRISMA_SLOW_QUERY_MS || "100", 10);
const ENABLE_QUERY_LOGGING = process.env.PRISMA_LOG_QUERIES === "true";

const prismaClientSingleton = (): PrismaClient => {
  const client = new PrismaClient({
    log: [
      { level: "query", emit: "event" },
      { level: "error", emit: "stdout" },
      { level: "warn", emit: "stdout" },
    ],
  });

  // Log slow queries (enabled in development or when PRISMA_LOG_QUERIES=true)
  if (process.env.NODE_ENV === "development" || ENABLE_QUERY_LOGGING) {
    client.$on("query", (e) => {
      if (e.duration > SLOW_QUERY_THRESHOLD_MS) {
        logger.warn(
          { 
            query: e.query, 
            params: e.params,
            duration: e.duration,
            threshold: SLOW_QUERY_THRESHOLD_MS,
          },
          `[Prisma] Slow query detected (>${SLOW_QUERY_THRESHOLD_MS}ms)`
        );
      }
    });
  }

  return client;
};

export const prisma = globalThis.__prisma ?? prismaClientSingleton();

if (process.env.NODE_ENV !== "production") {
  globalThis.__prisma = prisma;
}

/**
 * Connect to PostgreSQL database
 */
export async function connectDatabase(): Promise<void> {
  try {
    await prisma.$connect();
    logger.info("[Database] PostgreSQL connected successfully");
  } catch (error) {
    logger.error({ error }, "[Database] Failed to connect to PostgreSQL");
    throw error;
  }
}

/**
 * Disconnect from PostgreSQL database
 */
export async function disconnectDatabase(): Promise<void> {
  try {
    await prisma.$disconnect();
    logger.info("[Database] PostgreSQL disconnected");
  } catch (error) {
    logger.error({ error }, "[Database] Error disconnecting from PostgreSQL");
  }
}

/**
 * Health check for PostgreSQL connection
 */
export async function checkDatabaseHealth(): Promise<{
  healthy: boolean;
  latencyMs: number;
  error?: string;
}> {
  const start = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return {
      healthy: true,
      latencyMs: Date.now() - start,
    };
  } catch (error) {
    return {
      healthy: false,
      latencyMs: Date.now() - start,
      error: error instanceof Error ? error.message : "Unknown error",
    };
  }
}

export { PrismaClient };
