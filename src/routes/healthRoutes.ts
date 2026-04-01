/**
 * Health Routes Module
 * Single Responsibility: Health check endpoints
 */

import { Express, Request, Response } from "express";
import { isApplicationShuttingDown } from "../lib/gracefulShutdown.js";
import { checkDatabaseHealth } from "../database/prismaClient.js";
import { getRedisClient } from "../cache/redisClient.js";
import { countMerchantsByPlan } from "../database/repositories/merchantRepository.js";
import { metrics } from "../lib/metrics.js";
import { getCachedMigrationStatus } from "../database/migrationStatus.js";
import { logger } from "../utils/logger.js";
import { MCPServerConfig } from "../mcp/ucpMappers.js";

export function setupHealthRoutes(app: Express, config: MCPServerConfig): void {
  // Enriched health check with Redis, PostgreSQL, latency, merchants, uptime
  app.get("/health", async (_req: Request, res: Response) => {
    if (isApplicationShuttingDown()) {
      return res.status(503).json({
        status: "shutting_down",
        server: config.serverName ?? "agentic-catalog-server",
        timestamp: new Date().toISOString(),
        message: "Server is shutting down",
      });
    }

    // Check Redis status
    let redisStatus: "connected" | "disconnected" = "disconnected";
    try {
      const redis = getRedisClient();
      const pong = await redis.ping();
      redisStatus = pong === "PONG" ? "connected" : "disconnected";
      metrics.setRedisStatus(redisStatus === "connected");
    } catch {
      redisStatus = "disconnected";
      metrics.setRedisStatus(false);
    }

    // Check PostgreSQL status and latency
    const dbHealth = await checkDatabaseHealth();
    const postgresStatus = dbHealth.healthy ? "connected" : "disconnected";
    metrics.setPostgresStatus(dbHealth.healthy);

    // Count active merchants
    let activeMerchants = 0;
    try {
      const merchantCounts = await countMerchantsByPlan();
      activeMerchants = Object.values(merchantCounts).reduce((sum, count) => sum + count, 0);
    } catch {
      // Ignore errors, default to 0
    }

    const isHealthy = redisStatus === "connected" && dbHealth.healthy;

    res.status(isHealthy ? 200 : 503).json({
      status: isHealthy ? "healthy" : "degraded",
      server: config.serverName ?? "agentic-catalog-server",
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      redis: {
        status: redisStatus,
      },
      postgres: {
        status: postgresStatus,
        latencyMs: dbHealth.latencyMs,
        error: dbHealth.error,
      },
      merchants: {
        active: activeMerchants,
      },
    });
  });

  // Readiness probe - checks database and migration status
  app.get("/health/ready", async (_req: Request, res: Response) => {
    if (isApplicationShuttingDown()) {
      return res.status(503).json({
        status: "shutting_down",
        server: config.serverName ?? "agentic-catalog-server",
        timestamp: new Date().toISOString(),
        message: "Server is shutting down",
      });
    }

    const checks: {
      database: { healthy: boolean; latencyMs: number; error?: string };
      migrations: { isUpToDate: boolean; appliedMigrations: number; lastMigration: string | null; error?: string };
    } = {
      database: { healthy: false, latencyMs: 0 },
      migrations: { isUpToDate: false, appliedMigrations: 0, lastMigration: null },
    };

    try {
      const dbHealth = await checkDatabaseHealth();
      checks.database = dbHealth;

      const migrationStatus = await getCachedMigrationStatus();
      checks.migrations = {
        isUpToDate: migrationStatus.isUpToDate,
        appliedMigrations: migrationStatus.appliedMigrations,
        lastMigration: migrationStatus.lastMigration,
        error: migrationStatus.error,
      };

      const isReady = checks.database.healthy && checks.migrations.isUpToDate;

      res.status(isReady ? 200 : 503).json({
        status: isReady ? "ready" : "not_ready",
        server: config.serverName ?? "agentic-catalog-server",
        timestamp: new Date().toISOString(),
        checks,
        message: !isReady
          ? !checks.database.healthy
            ? "Database connection failed"
            : "Database migrations pending or failed"
          : undefined,
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      logger.error({ error }, "[Health] Readiness check failed");

      res.status(503).json({
        status: "not_ready",
        server: config.serverName ?? "agentic-catalog-server",
        timestamp: new Date().toISOString(),
        checks,
        error: errorMessage,
      });
    }
  });

  // Detailed health check for monitoring dashboards
  app.get("/health/detailed", async (_req: Request, res: Response) => {
    if (isApplicationShuttingDown()) {
      return res.status(503).json({
        status: "shutting_down",
        server: config.serverName ?? "agentic-catalog-server",
        timestamp: new Date().toISOString(),
        message: "Server is shutting down",
      });
    }

    try {
      // Check Redis with timeout
      let redisCheck: { status: string; latencyMs: number; error?: string } = {
        status: "unhealthy",
        latencyMs: 0,
      };
      try {
        const redisStart = Date.now();
        const redis = getRedisClient();
        const pong = await Promise.race([
          redis.ping(),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("Redis timeout (2s)")), 2000)
          ),
        ]);
        redisCheck = {
          status: pong === "PONG" ? "healthy" : "unhealthy",
          latencyMs: Date.now() - redisStart,
        };
      } catch (error) {
        redisCheck = {
          status: "unhealthy",
          latencyMs: 0,
          error: error instanceof Error ? error.message : "Unknown error",
        };
      }

      const [dbHealth, migrationStatus] = await Promise.all([
        checkDatabaseHealth(),
        getCachedMigrationStatus(),
      ]);

      // Memory usage
      const mem = process.memoryUsage();
      const memory = {
        heapUsedMB: Math.round(mem.heapUsed / 1024 / 1024 * 100) / 100,
        heapTotalMB: Math.round(mem.heapTotal / 1024 / 1024 * 100) / 100,
        rssMB: Math.round(mem.rss / 1024 / 1024 * 100) / 100,
        externalMB: Math.round(mem.external / 1024 / 1024 * 100) / 100,
        usagePercent: Math.round((mem.heapUsed / mem.heapTotal) * 10000) / 100,
      };

      const isHealthy =
        dbHealth.healthy &&
        migrationStatus.isUpToDate &&
        redisCheck.status === "healthy";

      res.status(isHealthy ? 200 : 503).json({
        status: isHealthy ? "healthy" : "degraded",
        server: config.serverName ?? "agentic-catalog-server",
        version: process.env.npm_package_version || "1.0.0",
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        checks: {
          database: {
            status: dbHealth.healthy ? "healthy" : "unhealthy",
            latencyMs: dbHealth.latencyMs,
            error: dbHealth.error,
          },
          redis: redisCheck,
          migrations: {
            status: migrationStatus.isUpToDate ? "current" : "pending",
            appliedCount: migrationStatus.appliedMigrations,
            lastMigration: migrationStatus.lastMigration,
            lastMigrationTime: migrationStatus.lastMigrationTime,
            pendingMigrations: migrationStatus.pendingMigrations,
            error: migrationStatus.error,
          },
        },
        memory,
        environment: {
          nodeVersion: process.version,
          nodeEnv: process.env.NODE_ENV || "development",
        },
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      res.status(503).json({
        status: "error",
        error: errorMessage,
        timestamp: new Date().toISOString(),
      });
    }
  });
}
