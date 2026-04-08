/**
 * Graceful Shutdown Manager
 *
 * Orchestrates the orderly shutdown of all application components:
 * 1. Stop accepting new HTTP connections
 * 2. Wait for pending requests to complete (with timeout)
 * 3. Disconnect Prisma database
 * 4. Close Redis connections
 * 5. Flush Pino logs
 * 6. Flush OpenTelemetry spans
 * 7. Force exit if shutdown is blocked (global timeout)
 */

import type { Server } from "http";
import type { Logger } from "pino";
import { logger as globalLogger } from "../utils/logger.js";

export interface ShutdownableResource {
  name: string;
  shutdown: () => Promise<void>;
  priority: number; // Lower number = higher priority (shutdown first)
}

export interface GracefulShutdownConfig {
  httpTimeout?: number; // Timeout for pending HTTP requests (default: 30s)
  globalTimeout?: number; // Force exit timeout (default: 60s)
  logger?: Logger;
  exitOnShutdown?: boolean; // Whether to call process.exit after shutdown (default: true)
}

export type ShutdownState = "running" | "shutting_down" | "shutdown";

const DEFAULT_HTTP_TIMEOUT = 30_000;
const DEFAULT_GLOBAL_TIMEOUT = 60_000;

/**
 * GracefulShutdown orchestrates the shutdown sequence of the application.
 * It ensures resources are closed in the correct order and respects timeouts.
 */
export class GracefulShutdown {
  private state: ShutdownState = "running";
  private httpServer: Server | null = null;
  private readonly activeConnections = new Set<import("net").Socket>();
  private resources: ShutdownableResource[] = [];
  private readonly httpTimeout: number;
  private readonly globalTimeout: number;
  private readonly logger?: Logger;
  private readonly exitOnShutdown: boolean;
  private shutdownPromise: Promise<void> | null = null;

  constructor(config: GracefulShutdownConfig = {}) {
    this.httpTimeout = config.httpTimeout ?? DEFAULT_HTTP_TIMEOUT;
    this.globalTimeout = config.globalTimeout ?? DEFAULT_GLOBAL_TIMEOUT;
    this.logger = config.logger;
    this.exitOnShutdown = config.exitOnShutdown ?? true;
  }

  /**
   * Get the current shutdown state.
   */
  getState(): ShutdownState {
    return this.state;
  }

  /**
   * Check if the application is shutting down.
   */
  isShuttingDown(): boolean {
    return this.state !== "running";
  }

  /**
   * Register the HTTP server for graceful shutdown.
   * Starts tracking connections immediately so none are missed.
   */
  registerHttpServer(server: Server): void {
    this.httpServer = server;
    server.on("connection", (socket) => {
      this.activeConnections.add(socket);
      socket.on("close", () => this.activeConnections.delete(socket));
    });
  }

  /**
   * Register a resource that needs to be shut down.
   * Resources are shut down in order of priority (lower = first).
   */
  registerResource(resource: ShutdownableResource): void {
    this.resources.push(resource);
    // Sort by priority (ascending)
    this.resources.sort((a, b) => a.priority - b.priority);
  }

  /**
   * Register multiple resources at once.
   */
  registerResources(resources: ShutdownableResource[]): void {
    resources.forEach((r) => this.registerResource(r));
  }

  /**
   * Setup signal handlers for SIGTERM and SIGINT.
   */
  setupSignalHandlers(): void {
    const handleSignal = (signal: string) => {
      this.log("info", `Received ${signal}, initiating graceful shutdown...`);
      this.shutdown().catch((err) => {
        this.log("error", "Shutdown failed", { error: String(err) });
        process.exit(1);
      });
    };

    process.on("SIGTERM", () => handleSignal("SIGTERM"));
    process.on("SIGINT", () => handleSignal("SIGINT"));
  }

  /**
   * Execute the graceful shutdown sequence.
   * Returns a promise that resolves when shutdown is complete.
   */
  async shutdown(): Promise<void> {
    // Prevent multiple simultaneous shutdowns
    if (this.shutdownPromise) {
      return this.shutdownPromise;
    }

    this.state = "shutting_down";
    this.shutdownPromise = this.executeShutdown();
    return this.shutdownPromise;
  }

  private async executeShutdown(): Promise<void> {
    const startTime = Date.now();
    this.log("info", "Starting graceful shutdown sequence", {
      httpTimeout: this.httpTimeout,
      globalTimeout: this.globalTimeout,
      resourceCount: this.resources.length,
    });

    // Setup global timeout to force exit if shutdown is blocked
    const globalTimeoutId = setTimeout(() => {
      this.log("error", "Graceful shutdown timed out, forcing exit", {
        elapsed: Date.now() - startTime,
        timeout: this.globalTimeout,
      });
      process.exit(1);
    }, this.globalTimeout);

    try {
      // Step 1: Stop accepting new HTTP connections
      await this.closeHttpServer();

      // Step 2: Shutdown all registered resources in order
      for (const resource of this.resources) {
        await this.shutdownResource(resource);
      }

      this.state = "shutdown";
      const elapsed = Date.now() - startTime;
      this.log("info", "Graceful shutdown completed successfully", { elapsed });
    } catch (err) {
      this.log("error", "Error during graceful shutdown", {
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    } finally {
      clearTimeout(globalTimeoutId);
    }

    // Exit after successful shutdown (unless disabled for testing)
    if (this.exitOnShutdown) {
      process.exit(0);
    }
  }

  private async closeHttpServer(): Promise<void> {
    if (!this.httpServer) {
      this.log("debug", "No HTTP server registered, skipping");
      return;
    }

    return new Promise<void>((resolve, reject) => {
      this.log("info", "Stopping HTTP server (no new connections)", {
        activeConnections: this.activeConnections.size,
      });

      // Setup timeout for pending requests
      const timeoutId = setTimeout(() => {
        this.log("warn", "HTTP timeout reached, destroying remaining connections", {
          activeConnections: this.activeConnections.size,
        });
        // Use Node 18.2+ closeAllConnections if available, else destroy tracked sockets
        if (typeof this.httpServer!.closeAllConnections === "function") {
          this.httpServer!.closeAllConnections();
        } else {
          this.activeConnections.forEach((socket) => socket.destroy());
        }
        resolve();
      }, this.httpTimeout);

      // Close server (stop accepting new connections)
      this.httpServer!.close((err) => {
        clearTimeout(timeoutId);
        if (err) {
          if ((err as NodeJS.ErrnoException).code === "ERR_SERVER_NOT_RUNNING") {
            this.log("debug", "HTTP server was not running");
            resolve();
          } else {
            this.log("error", "Error closing HTTP server", { error: err.message });
            reject(err);
          }
        } else {
          this.log("info", "HTTP server closed successfully");
          resolve();
        }
      });
    });
  }

  private async shutdownResource(resource: ShutdownableResource): Promise<void> {
    const startTime = Date.now();
    this.log("info", `Shutting down resource: ${resource.name}`);

    try {
      await resource.shutdown();
      this.log("info", `Resource ${resource.name} shut down successfully`, {
        elapsed: Date.now() - startTime,
      });
    } catch (err) {
      this.log("error", `Error shutting down resource: ${resource.name}`, {
        error: err instanceof Error ? err.message : String(err),
      });
      // Continue with other resources even if one fails
    }
  }

  private log(
    level: "info" | "warn" | "error" | "debug",
    message: string,
    context?: Record<string, unknown>
  ): void {
    const logEntry = { ...context, component: "GracefulShutdown" };
    if (this.logger) {
      this.logger[level](logEntry, message);
    } else {
      // Use global logger as fallback
      globalLogger[level](logEntry, message);
    }
  }
}

// Singleton instance for application-wide access
let shutdownManagerInstance: GracefulShutdown | null = null;

/**
 * Get or create the singleton GracefulShutdown instance.
 */
export function getShutdownManager(config?: GracefulShutdownConfig): GracefulShutdown {
  if (!shutdownManagerInstance) {
    shutdownManagerInstance = new GracefulShutdown(config);
  }
  return shutdownManagerInstance;
}

/**
 * Check if the application is currently shutting down.
 * Useful for health checks and middleware.
 */
export function isApplicationShuttingDown(): boolean {
  return shutdownManagerInstance?.isShuttingDown() ?? false;
}

/**
 * Reset the shutdown manager (primarily for testing).
 */
export function resetShutdownManager(): void {
  shutdownManagerInstance = null;
}

/**
 * Create shutdown resources for common application components.
 */
export const createShutdownResources = {
  /**
   * Create Prisma shutdown resource.
   */
  prisma(disconnectFn: () => Promise<void>): ShutdownableResource {
    return {
      name: "Prisma",
      priority: 10,
      shutdown: disconnectFn,
    };
  },

  /**
   * Create Redis shutdown resource.
   */
  redis(closeFn: () => Promise<void>): ShutdownableResource {
    return {
      name: "Redis",
      priority: 20,
      shutdown: closeFn,
    };
  },

  /**
   * Create Pino logger flush resource.
   */
  pinoLogger(logger: Logger): ShutdownableResource {
    return {
      name: "Pino Logger",
      priority: 90,
      shutdown: () =>
        new Promise<void>((resolve) => {
          // pino.final() or logger.flush() with callback
          if (typeof logger.flush === "function") {
            logger.flush();
          }
          // Give pino some time to flush
          setTimeout(resolve, 100);
        }),
    };
  },

  /**
   * Create OpenTelemetry shutdown resource.
   */
  openTelemetry(shutdownFn: () => Promise<void>): ShutdownableResource {
    return {
      name: "OpenTelemetry",
      priority: 95,
      shutdown: shutdownFn,
    };
  },
};
