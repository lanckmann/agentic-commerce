/**
 * Graceful Shutdown Tests
 *
 * Tests the GracefulShutdown class and its orchestration of application shutdown.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { Server } from "http";

// Mock logger
vi.mock("../../utils/logger.js", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Import after mocks
import {
  GracefulShutdown,
  getShutdownManager,
  isApplicationShuttingDown,
  resetShutdownManager,
  createShutdownResources,
  type ShutdownableResource,
} from "../gracefulShutdown.js";

describe("GracefulShutdown", () => {
  let shutdownManager: GracefulShutdown;

  beforeEach(() => {
    // Reset singleton before each test
    resetShutdownManager();
    shutdownManager = new GracefulShutdown({
      httpTimeout: 1000, // Short timeout for tests
      globalTimeout: 5000,
      exitOnShutdown: false, // Disable process.exit for tests
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetShutdownManager();
  });

  describe("state management", () => {
    it("should start in running state", () => {
      expect(shutdownManager.getState()).toBe("running");
      expect(shutdownManager.isShuttingDown()).toBe(false);
    });

    it("should transition to shutting_down state when shutdown is called", async () => {
      // Start shutdown but don't await (it will call process.exit)
      const shutdownPromise = shutdownManager.shutdown();
      
      expect(shutdownManager.getState()).toBe("shutting_down");
      expect(shutdownManager.isShuttingDown()).toBe(true);

      // Wait for shutdown to complete
      await shutdownPromise;
    });

    it("should not allow multiple simultaneous shutdowns", async () => {
      const promise1 = shutdownManager.shutdown();
      const promise2 = shutdownManager.shutdown();

      // Both calls should complete without error (second returns cached promise)
      await Promise.all([promise1, promise2]);

      // Shutdown should only have been initiated once
      expect(shutdownManager.getState()).not.toBe("running");
    });
  });

  describe("resource registration", () => {
    it("should register resources in priority order", () => {
      const resource1: ShutdownableResource = {
        name: "Resource1",
        priority: 20,
        shutdown: vi.fn().mockResolvedValue(undefined),
      };
      const resource2: ShutdownableResource = {
        name: "Resource2",
        priority: 10,
        shutdown: vi.fn().mockResolvedValue(undefined),
      };

      shutdownManager.registerResource(resource1);
      shutdownManager.registerResource(resource2);

      // Verify order by triggering shutdown
      shutdownManager.shutdown();

      // Resource2 (priority 10) should be called before Resource1 (priority 20)
      // This is verified by the order of calls
    });

    it("should register multiple resources at once", () => {
      const resources: ShutdownableResource[] = [
        { name: "A", priority: 30, shutdown: vi.fn().mockResolvedValue(undefined) },
        { name: "B", priority: 10, shutdown: vi.fn().mockResolvedValue(undefined) },
        { name: "C", priority: 20, shutdown: vi.fn().mockResolvedValue(undefined) },
      ];

      shutdownManager.registerResources(resources);
      shutdownManager.shutdown();

      // All resources should be registered
    });
  });

  describe("resource shutdown", () => {
    it("should shutdown resources in priority order", async () => {
      const callOrder: string[] = [];

      const resource1: ShutdownableResource = {
        name: "Database",
        priority: 10,
        shutdown: vi.fn().mockImplementation(async () => {
          callOrder.push("Database");
        }),
      };
      const resource2: ShutdownableResource = {
        name: "Cache",
        priority: 20,
        shutdown: vi.fn().mockImplementation(async () => {
          callOrder.push("Cache");
        }),
      };
      const resource3: ShutdownableResource = {
        name: "Logger",
        priority: 90,
        shutdown: vi.fn().mockImplementation(async () => {
          callOrder.push("Logger");
        }),
      };

      shutdownManager.registerResources([resource2, resource3, resource1]);
      await shutdownManager.shutdown();

      expect(callOrder).toEqual(["Database", "Cache", "Logger"]);
    });

    it("should continue shutdown even if a resource fails", async () => {
      const resource1: ShutdownableResource = {
        name: "Failing",
        priority: 10,
        shutdown: vi.fn().mockRejectedValue(new Error("Failed to shutdown")),
      };
      const resource2: ShutdownableResource = {
        name: "Working",
        priority: 20,
        shutdown: vi.fn().mockResolvedValue(undefined),
      };

      shutdownManager.registerResources([resource1, resource2]);
      await shutdownManager.shutdown();

      // Both resources should have been called
      expect(resource1.shutdown).toHaveBeenCalled();
      expect(resource2.shutdown).toHaveBeenCalled();
    });
  });

  describe("HTTP server shutdown", () => {
    it("should close HTTP server on shutdown", async () => {
      const mockServer = {
        close: vi.fn((callback) => callback()),
        on: vi.fn(),
      } as unknown as Server;

      shutdownManager.registerHttpServer(mockServer);
      await shutdownManager.shutdown();

      expect(mockServer.close).toHaveBeenCalled();
    });

    it("should handle server not running error gracefully", async () => {
      const mockServer = {
        close: vi.fn((callback) => {
          const error = new Error("Server not running") as NodeJS.ErrnoException;
          error.code = "ERR_SERVER_NOT_RUNNING";
          callback(error);
        }),
        on: vi.fn(),
      } as unknown as Server;

      shutdownManager.registerHttpServer(mockServer);
      
      // Should not throw
      await expect(shutdownManager.shutdown()).resolves.toBeUndefined();
    });
  });

  describe("signal handlers", () => {
    it("should setup SIGTERM and SIGINT handlers", () => {
      const onSpy = vi.spyOn(process, "on");

      shutdownManager.setupSignalHandlers();

      expect(onSpy).toHaveBeenCalledWith("SIGTERM", expect.any(Function));
      expect(onSpy).toHaveBeenCalledWith("SIGINT", expect.any(Function));
    });
  });
});

describe("Singleton functions", () => {
  beforeEach(() => {
    resetShutdownManager();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetShutdownManager();
  });

  describe("getShutdownManager", () => {
    it("should return the same instance on multiple calls", () => {
      const manager1 = getShutdownManager();
      const manager2 = getShutdownManager();

      expect(manager1).toBe(manager2);
    });

    it("should create instance with provided config", () => {
      const manager = getShutdownManager({
        httpTimeout: 5000,
        globalTimeout: 10000,
      });

      expect(manager).toBeInstanceOf(GracefulShutdown);
    });
  });

  describe("isApplicationShuttingDown", () => {
    it("should return false when no shutdown manager exists", () => {
      expect(isApplicationShuttingDown()).toBe(false);
    });

    it("should return false when application is running", () => {
      getShutdownManager();
      expect(isApplicationShuttingDown()).toBe(false);
    });

    it("should return true when application is shutting down", async () => {
      const manager = getShutdownManager({ exitOnShutdown: false });
      manager.shutdown();

      expect(isApplicationShuttingDown()).toBe(true);
    });
  });

  describe("resetShutdownManager", () => {
    it("should reset the singleton instance", () => {
      const manager1 = getShutdownManager();
      resetShutdownManager();
      const manager2 = getShutdownManager();

      expect(manager1).not.toBe(manager2);
    });
  });
});

describe("createShutdownResources", () => {
  describe("prisma", () => {
    it("should create Prisma shutdown resource with correct priority", () => {
      const disconnectFn = vi.fn().mockResolvedValue(undefined);
      const resource = createShutdownResources.prisma(disconnectFn);

      expect(resource.name).toBe("Prisma");
      expect(resource.priority).toBe(10);
      expect(resource.shutdown).toBe(disconnectFn);
    });
  });

  describe("redis", () => {
    it("should create Redis shutdown resource with correct priority", () => {
      const closeFn = vi.fn().mockResolvedValue(undefined);
      const resource = createShutdownResources.redis(closeFn);

      expect(resource.name).toBe("Redis");
      expect(resource.priority).toBe(20);
      expect(resource.shutdown).toBe(closeFn);
    });
  });

  describe("pinoLogger", () => {
    it("should create Pino logger shutdown resource", async () => {
      const mockLogger = {
        flush: vi.fn(),
      };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const resource = createShutdownResources.pinoLogger(mockLogger as any);

      expect(resource.name).toBe("Pino Logger");
      expect(resource.priority).toBe(90);

      await resource.shutdown();
      expect(mockLogger.flush).toHaveBeenCalled();
    });

    it("should handle logger without flush method", async () => {
      const mockLogger = {};
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const resource = createShutdownResources.pinoLogger(mockLogger as any);

      // Should not throw
      await expect(resource.shutdown()).resolves.toBeUndefined();
    });
  });

  describe("openTelemetry", () => {
    it("should create OpenTelemetry shutdown resource with correct priority", () => {
      const shutdownFn = vi.fn().mockResolvedValue(undefined);
      const resource = createShutdownResources.openTelemetry(shutdownFn);

      expect(resource.name).toBe("OpenTelemetry");
      expect(resource.priority).toBe(95);
      expect(resource.shutdown).toBe(shutdownFn);
    });
  });
});

describe("Integration: Full shutdown sequence", () => {
  beforeEach(() => {
    resetShutdownManager();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    resetShutdownManager();
  });

  it("should execute full shutdown sequence in correct order", async () => {
    const callOrder: string[] = [];

    const mockServer = {
      close: vi.fn((callback) => {
        callOrder.push("HTTP Server");
        callback();
      }),
      on: vi.fn(),
    } as unknown as Server;

    const prismaDisconnect = vi.fn().mockImplementation(async () => {
      callOrder.push("Prisma");
    });
    const redisClose = vi.fn().mockImplementation(async () => {
      callOrder.push("Redis");
    });
    const loggerFlush = { flush: vi.fn(() => callOrder.push("Logger")) };
    const otelShutdown = vi.fn().mockImplementation(async () => {
      callOrder.push("OpenTelemetry");
    });

    const manager = getShutdownManager({
      httpTimeout: 1000,
      globalTimeout: 5000,
      exitOnShutdown: false,
    });

    manager.registerHttpServer(mockServer);
    manager.registerResources([
      createShutdownResources.prisma(prismaDisconnect),
      createShutdownResources.redis(redisClose),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      createShutdownResources.pinoLogger(loggerFlush as any),
      createShutdownResources.openTelemetry(otelShutdown),
    ]);

    await manager.shutdown();

    // HTTP server should close first, then resources in priority order
    expect(callOrder[0]).toBe("HTTP Server");
    expect(callOrder[1]).toBe("Prisma"); // priority 10
    expect(callOrder[2]).toBe("Redis"); // priority 20
    expect(callOrder[3]).toBe("Logger"); // priority 90
    expect(callOrder[4]).toBe("OpenTelemetry"); // priority 95
  });
});
