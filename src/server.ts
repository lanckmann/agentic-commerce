/**
 * Server Entry Point
 * Orchestrates all modules: app configuration, MCP server, transport, routes, and startup
 * Single Responsibility: Module composition and server lifecycle
 */

import "dotenv/config";
import http from "http";
import type { Server } from "http";
import { initializeTelemetry, shutdownTelemetry } from "./lib/telemetry.js";
import { initializeMetrics } from "./lib/metrics.js";
import { validateEnv } from "./lib/envValidator.js";
import { logger } from "./utils/logger.js";
import {
  getShutdownManager,
  createShutdownResources,
} from "./lib/gracefulShutdown.js";
import { disconnectDatabase } from "./database/prismaClient.js";
import { closeRedisConnection } from "./cache/redisClient.js";
import { tokenRefreshService } from "./services/tokenRefreshService.js";

// Import modular components
import { createExpressApp } from "./app.js";
import { createMCPCatalogServer, MCPServerConfig } from "./mcp/mcpServer.js";
import { createTransportManager } from "./mcp/mcpTransport.js";
import { setupAllRoutes } from "./routes/index.js";
import { runStartupSequence } from "./startup.js";

// ─── Server Factory ───────────────────────────────────────────────────────

export interface ServerInstance {
  start(): Promise<Server>;
  startStdio(): Promise<void>;
  getHttpServer(): Server | null;
}

export function createServer(config: MCPServerConfig): ServerInstance {
  const mcpServer = createMCPCatalogServer(config);
  const transportManager = createTransportManager();
  let httpServer: Server | null = null;

  return {
    async start(): Promise<Server> {
      // 1. Run startup sequence (security, analytics, merchant seeding, etc.)
      const { dataProvider } = await runStartupSequence(mcpServer);

      // 2. Create Express app with middlewares
      const app = createExpressApp();

      // 3. Setup MCP transport routes (SSE and message endpoints)
      transportManager.setupSSERoute(app, mcpServer.getServer());
      transportManager.setupMessageRoute(app, mcpServer.getServer());

      // 4. Setup all application routes
      setupAllRoutes(app, {
        config: mcpServer.getConfig(),
        dataProvider,
      });

      // 5. Start HTTP server
      // Use http.createServer(app) instead of app.listen() to work around
      // Express 5.x ESM compatibility issue where app.listen() loses router binding
      const port = config.port ?? parseInt(process.env.PORT || "3000", 10);
      httpServer = http.createServer(app).listen(port, () => {
        logger.info({
          port,
          endpoints: {
            sse: `/mcp/sse`,
            message: `/mcp/message`,
            health: `/health`,
            a2a_inbox: `/a2a/inbox`,
            a2a_capabilities: `/a2a/capabilities`,
            health_check: `/api/health`,
            slo_dashboard: `/api/admin/slo`,
            scheduler: `/api/scheduler/tasks`,
            audit_logs: `/api/audit-logs`,
            exports: `/api/exports`,
            webhook_queue: `/api/webhooks/queue/stats`,
          },
        }, "MCP Catalog Server (SSE) listening");
      });

      return httpServer;
    },

    async startStdio(): Promise<void> {
      await runStartupSequence(mcpServer);
      await transportManager.startStdio(mcpServer.getServer());
    },

    getHttpServer(): Server | null {
      return httpServer;
    },
  };
}

// ─── Main Entry Point ─────────────────────────────────────────────────────

// Initialize OpenTelemetry BEFORE anything else so the SDK can
// patch http/express/ioredis modules before they are loaded.
await initializeTelemetry();
await initializeMetrics();

// Validate environment variables at startup
const env = validateEnv();

const server = createServer({
  serverName: "agentic-catalog-server",
  serverVersion: "1.0.0",
  storeBaseUrl: `https://${env.SHOPIFY_STORE_DOMAIN}`,
  defaultCurrency: "USD",
  port: env.PORT,
});

// Start server and setup graceful shutdown
const httpServer = await server.start();

// ─── Graceful Shutdown Setup ─────────────────────────────────────────────────

const shutdownManager = getShutdownManager({
  httpTimeout: 30_000, // 30s for pending requests
  globalTimeout: 60_000, // 60s global timeout
  logger,
});

// Register HTTP server
shutdownManager.registerHttpServer(httpServer);

// Stop token refresh timers before closing connections
tokenRefreshService.stopAll();

// Register shutdown resources in order of priority
shutdownManager.registerResources([
  createShutdownResources.prisma(disconnectDatabase),
  createShutdownResources.redis(closeRedisConnection),
  createShutdownResources.pinoLogger(logger),
  createShutdownResources.openTelemetry(shutdownTelemetry),
]);

// Setup signal handlers
shutdownManager.setupSignalHandlers();

logger.info("Graceful shutdown handlers configured");
