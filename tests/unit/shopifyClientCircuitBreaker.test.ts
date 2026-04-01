/**
 * Tests unitaires pour l'intégration du Circuit Breaker dans ShopifyClient
 * @vitest-environment node
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";
import {
  CircuitBreaker,
  CircuitBreakerState,
  CircuitOpenError,
  SHOPIFY_CB_CONFIG,
} from "../../src/lib/circuitBreaker.js";
import { ShopifyClient, ShopifyHttpError, createShopifyClient } from "../../src/shopifyClient.js";

// ── Helpers ──────────────────────────────────────────────────────────────────

const validConfig = {
  storeDomain: "test-store.myshopify.com",
  accessToken: "shpat_test_token",
  storefrontAccessToken: "test_storefront_token",
};

/** Create a circuit breaker with the Shopify shouldTrip predicate */
function createTestCB(
  overrides: Partial<typeof SHOPIFY_CB_CONFIG> = {}
): CircuitBreaker {
  return new CircuitBreaker({
    ...SHOPIFY_CB_CONFIG,
    shouldTrip: (error: unknown) => {
      // Mirror the production predicate: 429 → don't trip, 5xx/network → trip
      if (error instanceof ShopifyHttpError) {
        return error.statusCode >= 500;
      }
      if (error instanceof Error) {
        return (
          error.message.includes("ECONNRESET") ||
          error.message.includes("ETIMEDOUT") ||
          error.message.includes("fetch failed") ||
          error.message.includes("Max retries")
        );
      }
      return true;
    },
    ...overrides,
  });
}

// ── Tests: CircuitBreaker shouldTrip predicate ───────────────────────────────

describe("CircuitBreaker shouldTrip predicate", () => {
  it("does NOT trip on 429 (rate limit) errors", async () => {
    const cb = createTestCB({ failureThreshold: 1 });

    // 429 should NOT open the circuit even with threshold=1
    for (let i = 0; i < 5; i++) {
      await expect(
        cb.execute(() => Promise.reject(new ShopifyHttpError(429, "Too Many Requests")))
      ).rejects.toThrow("Too Many Requests");
    }

    expect(cb.getState()).toBe(CircuitBreakerState.CLOSED);
  });

  it("does NOT trip on 400/401/403 (client errors)", async () => {
    const cb = createTestCB({ failureThreshold: 1 });

    await expect(
      cb.execute(() => Promise.reject(new ShopifyHttpError(400, "Bad Request")))
    ).rejects.toThrow("Bad Request");
    expect(cb.getState()).toBe(CircuitBreakerState.CLOSED);

    await expect(
      cb.execute(() => Promise.reject(new ShopifyHttpError(401, "Unauthorized")))
    ).rejects.toThrow("Unauthorized");
    expect(cb.getState()).toBe(CircuitBreakerState.CLOSED);

    await expect(
      cb.execute(() => Promise.reject(new ShopifyHttpError(403, "Forbidden")))
    ).rejects.toThrow("Forbidden");
    expect(cb.getState()).toBe(CircuitBreakerState.CLOSED);
  });

  it("DOES trip on 500 (server error)", async () => {
    const cb = createTestCB({ failureThreshold: 2 });

    await expect(
      cb.execute(() =>
        Promise.reject(new ShopifyHttpError(500, "Internal Server Error"))
      )
    ).rejects.toThrow("Internal Server Error");
    expect(cb.getState()).toBe(CircuitBreakerState.CLOSED); // 1 failure, threshold is 2

    await expect(
      cb.execute(() =>
        Promise.reject(new ShopifyHttpError(500, "Internal Server Error"))
      )
    ).rejects.toThrow("Internal Server Error");
    expect(cb.getState()).toBe(CircuitBreakerState.OPEN); // 2nd failure → OPEN
  });

  it("DOES trip on 502/503 (gateway errors)", async () => {
    const cb = createTestCB({ failureThreshold: 1 });

    await expect(
      cb.execute(() =>
        Promise.reject(new ShopifyHttpError(502, "Bad Gateway"))
      )
    ).rejects.toThrow("Bad Gateway");
    expect(cb.getState()).toBe(CircuitBreakerState.OPEN);
  });

  it("DOES trip on network errors (ECONNRESET)", async () => {
    const cb = createTestCB({ failureThreshold: 1 });

    await expect(
      cb.execute(() => Promise.reject(new Error("fetch failed: ECONNRESET")))
    ).rejects.toThrow("ECONNRESET");
    expect(cb.getState()).toBe(CircuitBreakerState.OPEN);
  });

  it("DOES trip on timeout errors (ETIMEDOUT)", async () => {
    const cb = createTestCB({ failureThreshold: 1 });

    await expect(
      cb.execute(() => Promise.reject(new Error("ETIMEDOUT")))
    ).rejects.toThrow("ETIMEDOUT");
    expect(cb.getState()).toBe(CircuitBreakerState.OPEN);
  });

  it("mixed 429s and 500s: only 500s count toward threshold", async () => {
    const cb = createTestCB({ failureThreshold: 3 });

    // 429 → no count
    await expect(
      cb.execute(() => Promise.reject(new ShopifyHttpError(429, "Rate limited")))
    ).rejects.toThrow();
    expect(cb.getMetrics().failureCalls).toBe(0);

    // 500 → count 1
    await expect(
      cb.execute(() => Promise.reject(new ShopifyHttpError(500, "Error")))
    ).rejects.toThrow();
    expect(cb.getMetrics().failureCalls).toBe(1);

    // 429 → no count
    await expect(
      cb.execute(() => Promise.reject(new ShopifyHttpError(429, "Rate limited")))
    ).rejects.toThrow();
    expect(cb.getMetrics().failureCalls).toBe(1);

    // 500 → count 2
    await expect(
      cb.execute(() => Promise.reject(new ShopifyHttpError(500, "Error")))
    ).rejects.toThrow();
    expect(cb.getMetrics().failureCalls).toBe(2);

    expect(cb.getState()).toBe(CircuitBreakerState.CLOSED); // still below threshold 3

    // 500 → count 3 → OPEN
    await expect(
      cb.execute(() => Promise.reject(new ShopifyHttpError(500, "Error")))
    ).rejects.toThrow();
    expect(cb.getState()).toBe(CircuitBreakerState.OPEN);
  });
});

// ── Tests: CircuitBreaker state machine (OPEN / HALF_OPEN recovery) ─────────

describe("CircuitBreaker OPEN → HALF_OPEN → CLOSED recovery", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("rejects immediately when circuit is OPEN", async () => {
    const cb = createTestCB({ failureThreshold: 1, resetTimeoutMs: 30000 });

    // Trip the circuit
    await expect(
      cb.execute(() => Promise.reject(new ShopifyHttpError(500, "Server Error")))
    ).rejects.toThrow("Server Error");
    expect(cb.getState()).toBe(CircuitBreakerState.OPEN);

    // Next call should fail fast with CircuitOpenError
    await expect(
      cb.execute(() => Promise.resolve("should not reach"))
    ).rejects.toThrow(CircuitOpenError);
  });

  it("transitions to HALF_OPEN after resetTimeoutMs", async () => {
    const cb = createTestCB({
      failureThreshold: 1,
      resetTimeoutMs: 30000,
    });

    await expect(
      cb.execute(() => Promise.reject(new ShopifyHttpError(500, "Error")))
    ).rejects.toThrow();
    expect(cb.getState()).toBe(CircuitBreakerState.OPEN);

    // Advance time past the reset timeout
    vi.advanceTimersByTime(30001);

    // Next call should go through (circuit transitions to HALF_OPEN)
    const result = await cb.execute(() => Promise.resolve("recovered"));
    expect(result).toBe("recovered");
    expect(cb.getState()).toBe(CircuitBreakerState.CLOSED);
  });

  it("re-opens on failure during HALF_OPEN after max attempts", async () => {
    const cb = createTestCB({
      failureThreshold: 1,
      resetTimeoutMs: 5000,
      halfOpenMaxAttempts: 2,
    });

    // Trip the circuit
    await expect(
      cb.execute(() => Promise.reject(new ShopifyHttpError(500, "Error")))
    ).rejects.toThrow();
    expect(cb.getState()).toBe(CircuitBreakerState.OPEN);

    // Advance past timeout → HALF_OPEN
    vi.advanceTimersByTime(5001);

    // Fail in HALF_OPEN (attempt 1)
    await expect(
      cb.execute(() => Promise.reject(new ShopifyHttpError(500, "Error")))
    ).rejects.toThrow();

    // Advance again (the failure set a new lastFailureTime)
    vi.advanceTimersByTime(5001);

    // Fail in HALF_OPEN (attempt 2) → should reopen
    await expect(
      cb.execute(() => Promise.reject(new ShopifyHttpError(500, "Error")))
    ).rejects.toThrow();
    expect(cb.getState()).toBe(CircuitBreakerState.OPEN);
  });
});

// ── Tests: ShopifyClient constructor integration ─────────────────────────────

describe("ShopifyClient circuit breaker integration", () => {
  it("creates internal circuit breakers when none provided", () => {
    const client = createShopifyClient(validConfig);
    const metrics = client.getCircuitBreakerMetrics();

    expect(metrics.admin).toBeDefined();
    expect(metrics.admin.state).toBe("CLOSED");
    expect(metrics.admin.totalCalls).toBe(0);
    expect(metrics.storefront).toBeDefined();
    expect(metrics.storefront.state).toBe("CLOSED");
  });

  it("uses a shared circuit breaker when provided", () => {
    const sharedCB = createTestCB();
    const client = createShopifyClient(validConfig, sharedCB);
    const metrics = client.getCircuitBreakerMetrics();

    // Both admin and storefront should share the same CB metrics object
    expect(metrics.admin).toEqual(metrics.storefront);
  });

  it("exposes getCircuitBreakerMetrics()", () => {
    const client = createShopifyClient(validConfig);
    const metrics = client.getCircuitBreakerMetrics();

    expect(metrics).toHaveProperty("admin");
    expect(metrics).toHaveProperty("storefront");
    expect(metrics.admin).toHaveProperty("totalCalls");
    expect(metrics.admin).toHaveProperty("successCalls");
    expect(metrics.admin).toHaveProperty("failureCalls");
    expect(metrics.admin).toHaveProperty("lastFailureTime");
    expect(metrics.admin).toHaveProperty("state");
  });
});

// ── Tests: ShopifyHttpError ──────────────────────────────────────────────────

describe("ShopifyHttpError", () => {
  it("carries status code and message", () => {
    const err = new ShopifyHttpError(503, "Service Unavailable");
    expect(err.statusCode).toBe(503);
    expect(err.message).toBe("Service Unavailable");
    expect(err.name).toBe("ShopifyHttpError");
    expect(err instanceof Error).toBe(true);
  });

  it("is catchable as Error", () => {
    try {
      throw new ShopifyHttpError(429, "Too Many Requests");
    } catch (e) {
      expect(e instanceof Error).toBe(true);
      expect((e as ShopifyHttpError).statusCode).toBe(429);
    }
  });
});

// ── Tests: CircuitBreaker metrics ────────────────────────────────────────────

describe("CircuitBreaker metrics tracking", () => {
  it("tracks total, success, and failure calls", async () => {
    const cb = createTestCB({ failureThreshold: 10 });

    await cb.execute(() => Promise.resolve("ok"));
    await cb.execute(() => Promise.resolve("ok"));
    await expect(
      cb.execute(() => Promise.reject(new ShopifyHttpError(500, "fail")))
    ).rejects.toThrow();

    const m = cb.getMetrics();
    expect(m.totalCalls).toBe(3);
    expect(m.successCalls).toBe(2);
    expect(m.failureCalls).toBe(1);
    expect(m.lastFailureTime).not.toBeNull();
  });

  it("429 errors are not counted in failureCalls", async () => {
    const cb = createTestCB({ failureThreshold: 10 });

    await expect(
      cb.execute(() => Promise.reject(new ShopifyHttpError(429, "Rate limited")))
    ).rejects.toThrow();

    const m = cb.getMetrics();
    expect(m.totalCalls).toBe(1);
    expect(m.failureCalls).toBe(0); // 429 did NOT count
  });

  it("reset() clears all metrics", async () => {
    const cb = createTestCB({ failureThreshold: 10 });
    await cb.execute(() => Promise.resolve("ok"));
    cb.reset();

    const m = cb.getMetrics();
    expect(m.totalCalls).toBe(0);
    expect(m.successCalls).toBe(0);
    expect(m.failureCalls).toBe(0);
    expect(m.lastFailureTime).toBeNull();
    expect(m.state).toBe("CLOSED");
  });
});

// ── Tests: SHOPIFY_CB_CONFIG defaults ────────────────────────────────────────

describe("SHOPIFY_CB_CONFIG defaults", () => {
  it("has correct default values", () => {
    expect(SHOPIFY_CB_CONFIG.failureThreshold).toBe(5);
    expect(SHOPIFY_CB_CONFIG.resetTimeoutMs).toBe(30000);
    expect(SHOPIFY_CB_CONFIG.halfOpenMaxAttempts).toBe(2);
  });
});
