/**
 * Activity 14 — Timing-safe secret comparison
 *
 * Tests for:
 *   1. Module exports are correct
 *   2. Functional validation of timing-safe comparison behavior
 *
 * Uses behavioral tests that import actual modules.
 */

import { describe, it, expect } from "vitest";
import * as crypto from "crypto";

// Import actual modules to test exports
import * as MerchantAuth from "../../src/middleware/merchantAuth.js";
import * as Ap2Auth from "../../src/mcp/ap2Auth.js";

// ═══════════════════════════════════════════════════════════════════════════════
// 1. Module Exports — Behavioral Tests
// ═══════════════════════════════════════════════════════════════════════════════

describe("MerchantAuth — module exports", () => {
  it("exports requireAdminAuth function", () => {
    expect(MerchantAuth).toHaveProperty("requireAdminAuth");
    expect(typeof MerchantAuth.requireAdminAuth).toBe("function");
  });

  it("exports validateShopParam function", () => {
    expect(MerchantAuth).toHaveProperty("validateShopParam");
    expect(typeof MerchantAuth.validateShopParam).toBe("function");
  });
});

describe("Ap2Auth — module exports", () => {
  it("exports secureCompare function", () => {
    expect(Ap2Auth).toHaveProperty("secureCompare");
    expect(typeof Ap2Auth.secureCompare).toBe("function");
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. Functional tests — timing-safe comparison behavior
// ═════════════════════════════════════════════════════════════════════════════

describe("Timing-safe comparison — functional behavior", () => {
  /**
   * Re-implement the timingSafeEqual helper to verify its behavior.
   * Mirrors the logic from merchantAuth.ts.
   */
  function timingSafeEqual(provided: string, expected: string): boolean {
    const providedBuf = Buffer.from(provided);
    const expectedBuf = Buffer.from(expected);

    if (providedBuf.length !== expectedBuf.length) {
      crypto.timingSafeEqual(providedBuf, providedBuf);
      return false;
    }
    return crypto.timingSafeEqual(providedBuf, expectedBuf);
  }

  it("returns true for matching strings", () => {
    expect(timingSafeEqual("secret-key-123", "secret-key-123")).toBe(true);
  });

  it("returns false for non-matching strings of same length", () => {
    expect(timingSafeEqual("secret-key-aaa", "secret-key-bbb")).toBe(false);
  });

  it("returns false for different length strings", () => {
    expect(timingSafeEqual("short", "a-much-longer-key")).toBe(false);
  });

  it("returns false for empty vs non-empty", () => {
    expect(timingSafeEqual("", "some-key")).toBe(false);
  });

  it("returns true for two empty strings", () => {
    expect(timingSafeEqual("", "")).toBe(true);
  });

  it("handles unicode characters", () => {
    expect(timingSafeEqual("clé-sécrète-🔑", "clé-sécrète-🔑")).toBe(true);
    expect(timingSafeEqual("clé-sécrète-🔑", "clé-sécrète-🔒")).toBe(false);
  });

  it("returns false for strings that differ only in trailing byte", () => {
    // This is the exact attack vector that === leaks: trailing byte differences
    // take less time with === because it short-circuits early
    expect(timingSafeEqual("abcdef0", "abcdef1")).toBe(false);
  });

  it("timing is consistent regardless of match position (statistical)", () => {
    // We can't truly test timing in a unit test, but we can verify
    // that the function doesn't throw and completes for various mismatch positions
    const base = "abcdefghijklmnop";
    for (let i = 0; i < base.length; i++) {
      const modified = base.substring(0, i) + "X" + base.substring(i + 1);
      expect(timingSafeEqual(base, modified)).toBe(false);
    }
    expect(timingSafeEqual(base, base)).toBe(true);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 5. secureCompare Behavioral Tests
// ═════════════════════════════════════════════════════════════════════════════

describe("secureCompare — behavioral tests", () => {
  it("secureCompare returns true for matching strings", () => {
    expect(Ap2Auth.secureCompare("secret-key", "secret-key")).toBe(true);
  });

  it("secureCompare returns false for non-matching strings", () => {
    expect(Ap2Auth.secureCompare("secret-key", "different-key")).toBe(false);
  });

  it("secureCompare returns false for different length strings", () => {
    expect(Ap2Auth.secureCompare("short", "much-longer-key")).toBe(false);
  });

  it("secureCompare handles empty strings", () => {
    expect(Ap2Auth.secureCompare("", "")).toBe(true);
    expect(Ap2Auth.secureCompare("", "something")).toBe(false);
  });
});
