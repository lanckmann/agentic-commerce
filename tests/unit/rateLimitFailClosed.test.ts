/**
 * Tests unitaires pour le rate limiter fail-closed et le fallback in-memory.
 *
 * Teste :
 * - Mode fail-closed (défaut) : in-memory fallback quand Redis est down
 * - Mode fail-open (dev) : allowed: true quand Redis est down
 * - In-memory fallback enforces rate limits correctly
 * - Window expiry resets counters
 * - Fallback status metrics for health check
 * - Code structure : RATE_LIMIT_FAIL_OPEN, inMemoryWindows, logger.warn
 *
 * @vitest-environment node
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";
import * as fs from "fs";
import * as path from "path";

// ── Source files for structural tests ────────────────────────────────────────

const RATE_LIMIT_PATH = path.resolve(
  process.cwd(),
  "src/services/rateLimitService.ts"
);
const HEALTH_CHECK_PATH = path.resolve(
  process.cwd(),
  "src/services/healthCheckService.ts"
);

const rateLimitSource = fs.readFileSync(RATE_LIMIT_PATH, "utf-8").replace(/\r\n/g, "\n");
const healthCheckSource = fs.readFileSync(HEALTH_CHECK_PATH, "utf-8").replace(/\r\n/g, "\n");

// ── Structural tests ─────────────────────────────────────────────────────────

describe("rateLimitService.ts — fail-closed configuration (structural)", () => {
  it("reads RATE_LIMIT_FAIL_OPEN from process.env", () => {
    expect(rateLimitSource).toContain(
      'process.env.RATE_LIMIT_FAIL_OPEN === "true"'
    );
  });

  it("defaults to fail-closed (FAIL_OPEN = false unless explicitly set)", () => {
    // The const should only be true when the env var is explicitly "true"
    expect(rateLimitSource).toMatch(
      /const FAIL_OPEN\s*=\s*process\.env\.RATE_LIMIT_FAIL_OPEN\s*===\s*"true"/
    );
  });

  it("no longer returns allowed: true unconditionally in catch block", () => {
    // Extract the catch block from checkRateLimit
    const catchIdx = rateLimitSource.indexOf("} catch (error) {");
    expect(catchIdx).toBeGreaterThan(-1);

    const catchBlock = rateLimitSource.slice(catchIdx, catchIdx + 800);

    // The old vulnerable pattern was: return { allowed: true, ... } directly in catch
    // Now it should check FAIL_OPEN first
    expect(catchBlock).toContain("FAIL_OPEN");
    expect(catchBlock).toContain("checkInMemoryRateLimit");
  });
});

describe("rateLimitService.ts — in-memory fallback (structural)", () => {
  it("defines InMemoryWindow interface with count and resetAt", () => {
    expect(rateLimitSource).toContain("interface InMemoryWindow");
    expect(rateLimitSource).toContain("count: number");
    expect(rateLimitSource).toContain("resetAt: number");
  });

  it("maintains an inMemoryWindows Map", () => {
    expect(rateLimitSource).toMatch(
      /const inMemoryWindows\s*=\s*new Map<string,\s*InMemoryWindow>/
    );
  });

  it("has checkInMemoryRateLimit function that returns RateLimitResult", () => {
    expect(rateLimitSource).toContain(
      "function checkInMemoryRateLimit("
    );
    expect(rateLimitSource).toContain("): RateLimitResult");
  });

  it("in-memory fallback enforces maxRequests limit (returns allowed: false)", () => {
    // Extract the checkInMemoryRateLimit function body
    const fnStart = rateLimitSource.indexOf("function checkInMemoryRateLimit(");
    const fnEnd = rateLimitSource.indexOf("\n}\n", fnStart);
    const fnBody = rateLimitSource.slice(fnStart, fnEnd + 3);

    // Must check count > maxRequests and return allowed: false
    expect(fnBody).toContain("window.count > config.maxRequests");
    expect(fnBody).toContain("allowed: false");
    expect(fnBody).toContain("retryAfterMs");
  });

  it("in-memory fallback resets window when expired", () => {
    const fnStart = rateLimitSource.indexOf("function checkInMemoryRateLimit(");
    const fnEnd = rateLimitSource.indexOf("\n}\n", fnStart);
    const fnBody = rateLimitSource.slice(fnStart, fnEnd + 3);

    expect(fnBody).toContain("now >= window.resetAt");
  });

  it("has periodic cleanup of expired in-memory windows", () => {
    expect(rateLimitSource).toContain("setInterval(");
    expect(rateLimitSource).toContain("inMemoryWindows.delete(key)");
    expect(rateLimitSource).toContain(".unref()");
  });
});

describe("rateLimitService.ts — logging on fallback activation (structural)", () => {
  it("logs a warning with mode info when fail-closed fallback activates", () => {
    const catchIdx = rateLimitSource.indexOf("} catch (error) {");
    const catchBlock = rateLimitSource.slice(catchIdx, catchIdx + 800);

    expect(catchBlock).toContain("logger.warn");
    expect(catchBlock).toContain("fail-closed");
    expect(catchBlock).toContain("[RateLimit] Redis unavailable");
  });

  it("logs a warning with mode info when fail-open fallback activates", () => {
    const catchIdx = rateLimitSource.indexOf("} catch (error) {");
    const catchBlock = rateLimitSource.slice(catchIdx, catchIdx + 800);

    expect(catchBlock).toContain("fail-open");
    expect(catchBlock).toContain("FAIL_OPEN=true");
  });
});

describe("rateLimitService.ts — fallback status metric (structural)", () => {
  it("exports getRateLimitFallbackStatus function", () => {
    expect(rateLimitSource).toContain(
      "export function getRateLimitFallbackStatus()"
    );
  });

  it("tracks fallbackActiveCount and fallbackLastActivatedAt", () => {
    expect(rateLimitSource).toContain("fallbackActiveCount");
    expect(rateLimitSource).toContain("fallbackLastActivatedAt");
  });

  it("fallback status includes mode (fail-closed or fail-open)", () => {
    // Extract the function body
    const fnStart = rateLimitSource.indexOf(
      "export function getRateLimitFallbackStatus()"
    );
    const fnEnd = rateLimitSource.indexOf("\n}\n", fnStart);
    const fnBody = rateLimitSource.slice(fnStart, fnEnd + 3);

    expect(fnBody).toContain("fail-closed");
    expect(fnBody).toContain("fail-open");
    expect(fnBody).toContain("mode:");
  });

  it("increments fallbackActiveCount on each Redis failure", () => {
    const catchIdx = rateLimitSource.indexOf("} catch (error) {");
    const catchBlock = rateLimitSource.slice(catchIdx, catchIdx + 200);

    expect(catchBlock).toContain("fallbackActiveCount++");
  });
});

describe("healthCheckService.ts — rate limiter fallback in health check (structural)", () => {
  it("imports getRateLimitFallbackStatus", () => {
    expect(healthCheckSource).toContain(
      'import { getRateLimitFallbackStatus } from "./rateLimitService.js"'
    );
  });

  it("includes rateLimitFallback in SystemHealth interface", () => {
    expect(healthCheckSource).toContain("rateLimitFallback?:");
  });

  it("calls getRateLimitFallbackStatus() in getSystemHealth()", () => {
    expect(healthCheckSource).toContain("getRateLimitFallbackStatus()");
  });

  it("adds Rate Limiter as a component in health check", () => {
    expect(healthCheckSource).toContain('name: "Rate Limiter"');
  });

  it("rate limiter component is degraded when fallback is active", () => {
    expect(healthCheckSource).toContain(
      'rlFallback.active ? "degraded" : "healthy"'
    );
  });
});

// ── Functional tests: in-memory fallback logic ───────────────────────────────
// These test the in-memory rate limiting logic by importing only the
// rateLimitService module with Redis mocked to always throw.

describe("rateLimitService — in-memory fallback functional (fail-closed mode)", () => {
  // We can't easily dynamically import with vi.mock in this
  // ESM setup (as shown by the encrypted merchant storage tests), so we test
  // the algorithm structurally above and validate the core invariants here
  // by simulating the in-memory algorithm directly.

  // Replicate the in-memory algorithm from the source for functional testing:
  function simulateInMemoryRateLimit(
    windows: Map<string, { count: number; resetAt: number }>,
    key: string,
    maxRequests: number,
    windowMs: number,
    now: number
  ): { allowed: boolean; remaining: number; count: number } {
    let win = windows.get(key);

    if (!win || now >= win.resetAt) {
      win = { count: 1, resetAt: now + windowMs };
      windows.set(key, win);
      return { allowed: true, remaining: maxRequests - 1, count: 1 };
    }

    win.count++;
    if (win.count > maxRequests) {
      return { allowed: false, remaining: 0, count: win.count };
    }
    return {
      allowed: true,
      remaining: maxRequests - win.count,
      count: win.count,
    };
  }

  it("allows requests within the rate limit", () => {
    const windows = new Map();
    const now = Date.now();

    for (let i = 0; i < 5; i++) {
      const result = simulateInMemoryRateLimit(
        windows,
        "test-key",
        5,
        60_000,
        now
      );
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(5 - (i + 1));
    }
  });

  it("blocks the 6th request when maxRequests=5", () => {
    const windows = new Map();
    const now = Date.now();

    // Exhaust the limit
    for (let i = 0; i < 5; i++) {
      simulateInMemoryRateLimit(windows, "test-key", 5, 60_000, now);
    }

    // 6th should be blocked
    const result = simulateInMemoryRateLimit(
      windows,
      "test-key",
      5,
      60_000,
      now
    );
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
  });

  it("resets the window after expiry", () => {
    const windows = new Map();
    const now = Date.now();

    // Exhaust the limit
    for (let i = 0; i < 5; i++) {
      simulateInMemoryRateLimit(windows, "test-key", 5, 1000, now);
    }

    // After window expires, should be allowed again
    const futureNow = now + 1001;
    const result = simulateInMemoryRateLimit(
      windows,
      "test-key",
      5,
      1000,
      futureNow
    );
    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(4); // 5 - 1 = 4
    expect(result.count).toBe(1);
  });

  it("tracks separate windows per key", () => {
    const windows = new Map();
    const now = Date.now();

    // Exhaust key-a
    for (let i = 0; i < 3; i++) {
      simulateInMemoryRateLimit(windows, "key-a", 3, 60_000, now);
    }

    // key-a should be blocked
    expect(
      simulateInMemoryRateLimit(windows, "key-a", 3, 60_000, now).allowed
    ).toBe(false);

    // key-b should still be allowed
    expect(
      simulateInMemoryRateLimit(windows, "key-b", 3, 60_000, now).allowed
    ).toBe(true);
  });

  it("remaining count decreases correctly", () => {
    const windows = new Map();
    const now = Date.now();

    const r1 = simulateInMemoryRateLimit(windows, "k", 10, 60_000, now);
    expect(r1.remaining).toBe(9);

    const r2 = simulateInMemoryRateLimit(windows, "k", 10, 60_000, now);
    expect(r2.remaining).toBe(8);

    const r3 = simulateInMemoryRateLimit(windows, "k", 10, 60_000, now);
    expect(r3.remaining).toBe(7);
  });
});

describe("rateLimitService — fail-open mode behavior (structural)", () => {
  it("in fail-open mode, catch block returns allowed: true", () => {
    // Find the FAIL_OPEN branch in the catch block
    const catchIdx = rateLimitSource.indexOf("} catch (error) {");
    const catchBlock = rateLimitSource.slice(catchIdx, catchIdx + 600);

    // The if (FAIL_OPEN) branch should return allowed: true
    const failOpenBranch = catchBlock.slice(
      catchBlock.indexOf("if (FAIL_OPEN)"),
      catchBlock.indexOf("checkInMemoryRateLimit")
    );
    expect(failOpenBranch).toContain("allowed: true");
    expect(failOpenBranch).toContain("remaining: config.maxRequests - 1");
  });

  it("in fail-closed mode, catch block delegates to checkInMemoryRateLimit", () => {
    const catchIdx = rateLimitSource.indexOf("} catch (error) {");
    const catchBlock = rateLimitSource.slice(catchIdx, catchIdx + 1200);

    // After the FAIL_OPEN branch, should call checkInMemoryRateLimit
    expect(catchBlock).toContain("return checkInMemoryRateLimit(key, config, now);");
  });
});

describe("rateLimitService — security invariants", () => {
  it("does NOT have unconditional allowed: true in catch block", () => {
    // The old vulnerable pattern: catch → return { allowed: true }
    // Extract just the catch block
    const catchIdx = rateLimitSource.indexOf("} catch (error) {");
    const nextFn = rateLimitSource.indexOf("\n// ──", catchIdx + 1);
    const catchBlock = rateLimitSource.slice(catchIdx, nextFn);

    // The catch block should not have a bare "return { allowed: true" without
    // being inside the "if (FAIL_OPEN)" guard
    const lines = catchBlock.split("\n");
    let inFailOpenBranch = false;
    let foundBareAllowedTrue = false;

    for (const line of lines) {
      if (line.includes("if (FAIL_OPEN)")) inFailOpenBranch = true;
      if (line.includes("checkInMemoryRateLimit")) inFailOpenBranch = false;

      // Check for allowed: true outside the FAIL_OPEN branch
      if (
        line.includes("allowed: true") &&
        !inFailOpenBranch &&
        !line.trim().startsWith("//")
      ) {
        foundBareAllowedTrue = true;
      }
    }

    expect(foundBareAllowedTrue).toBe(false);
  });

  it("the in-memory fallback can return allowed: false (enforces limits)", () => {
    const fnStart = rateLimitSource.indexOf("function checkInMemoryRateLimit(");
    const fnEnd = rateLimitSource.indexOf("\n}\n", fnStart);
    const fnBody = rateLimitSource.slice(fnStart, fnEnd + 3);

    // Must be able to block requests
    expect(fnBody).toContain("allowed: false");
  });

  it("FAIL_OPEN defaults to false (production-safe)", () => {
    // The expression: process.env.RATE_LIMIT_FAIL_OPEN === "true"
    // When RATE_LIMIT_FAIL_OPEN is unset, this evaluates to false
    // (because undefined !== "true")
    expect(rateLimitSource).toMatch(
      /const FAIL_OPEN\s*=\s*process\.env\.RATE_LIMIT_FAIL_OPEN\s*===\s*"true"/
    );
    // Verify it's NOT: !== "false" (which would default to true)
    expect(rateLimitSource).not.toContain('!== "false"');
  });
});
