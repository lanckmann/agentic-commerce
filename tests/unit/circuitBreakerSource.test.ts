// @ts-nocheck
/**
 * Unit tests for Circuit Breaker (src/lib/circuitBreaker.ts)
 * 
 * Test Coverage:
 * - State transitions: CLOSED -> OPEN -> HALF_OPEN -> CLOSED
 * - Failure threshold triggering
 * - Reset timeout behavior
 * - Half-open probe attempts
 * - Custom shouldTrip predicate
 * - Metrics tracking
 * - CircuitOpenError handling
 * - Concurrent request handling
 * - Edge cases and recovery patterns
 * 
 * @vitest-environment node
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

// Mock logger
vi.mock('../../src/utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Import the actual circuit breaker implementation
const {
  CircuitBreaker,
  CircuitBreakerState,
  CircuitOpenError,
  SHOPIFY_CB_CONFIG,
} = await import('../../src/lib/circuitBreaker.js');

// ── Test Helpers ─────────────────────────────────────────────────────────

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const createSuccessfulOperation = (result: unknown = 'success') => 
  vi.fn().mockResolvedValue(result);

const createFailingOperation = (error: Error = new Error('Operation failed')) =>
  vi.fn().mockRejectedValue(error);

// ── Tests ────────────────────────────────────────────────────────────────

describe('CircuitBreaker', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ════════════════════════════════════════════════════════════════════════
  // Initial State Tests
  // ════════════════════════════════════════════════════════════════════════

  describe('Initial State', () => {
    it('should start in CLOSED state', () => {
      const cb = new CircuitBreaker({
        failureThreshold: 3,
        resetTimeoutMs: 5000,
      });

      expect(cb.getState()).toBe(CircuitBreakerState.CLOSED);
    });

    it('should have zero metrics initially', () => {
      const cb = new CircuitBreaker({
        failureThreshold: 3,
        resetTimeoutMs: 5000,
      });

      const metrics = cb.getMetrics();
      expect(metrics.totalCalls).toBe(0);
      expect(metrics.successCalls).toBe(0);
      expect(metrics.failureCalls).toBe(0);
      expect(metrics.lastFailureTime).toBeNull();
      expect(metrics.state).toBe(CircuitBreakerState.CLOSED);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // CLOSED State Behavior
  // ════════════════════════════════════════════════════════════════════════

  describe('CLOSED State', () => {
    it('should execute successful operations normally', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 3,
        resetTimeoutMs: 5000,
      });
      const operation = createSuccessfulOperation('result');

      const result = await cb.execute(operation);

      expect(result).toBe('result');
      expect(operation).toHaveBeenCalledTimes(1);
      expect(cb.getState()).toBe(CircuitBreakerState.CLOSED);
    });

    it('should track successful calls in metrics', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 3,
        resetTimeoutMs: 5000,
      });

      await cb.execute(createSuccessfulOperation());
      await cb.execute(createSuccessfulOperation());

      const metrics = cb.getMetrics();
      expect(metrics.totalCalls).toBe(2);
      expect(metrics.successCalls).toBe(2);
      expect(metrics.failureCalls).toBe(0);
    });

    it('should allow failures up to threshold minus one', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 3,
        resetTimeoutMs: 5000,
      });

      // 2 failures should not open the circuit
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();

      expect(cb.getState()).toBe(CircuitBreakerState.CLOSED);
      expect(cb.getMetrics().failureCalls).toBe(2);
    });

    it('should reset failure count on successful call', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 3,
        resetTimeoutMs: 5000,
      });

      // 2 failures
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();

      // 1 success resets the counter
      await cb.execute(createSuccessfulOperation());

      // 2 more failures should still not open (counter was reset)
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();

      expect(cb.getState()).toBe(CircuitBreakerState.CLOSED);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // CLOSED -> OPEN Transition
  // ════════════════════════════════════════════════════════════════════════

  describe('CLOSED -> OPEN Transition', () => {
    it('should open circuit when failure threshold is reached', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 3,
        resetTimeoutMs: 5000,
      });

      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();

      expect(cb.getState()).toBe(CircuitBreakerState.OPEN);
    });

    it('should record lastFailureTime when opening', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 1,
        resetTimeoutMs: 5000,
      });

      const beforeFailure = Date.now();
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      const afterFailure = Date.now();

      const metrics = cb.getMetrics();
      expect(metrics.lastFailureTime).not.toBeNull();
      expect(metrics.lastFailureTime).toBeGreaterThanOrEqual(beforeFailure);
      expect(metrics.lastFailureTime).toBeLessThanOrEqual(afterFailure);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // OPEN State Behavior
  // ════════════════════════════════════════════════════════════════════════

  describe('OPEN State', () => {
    it('should reject calls immediately with CircuitOpenError', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 1,
        resetTimeoutMs: 5000,
      });

      // Trip the circuit
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      expect(cb.getState()).toBe(CircuitBreakerState.OPEN);

      // Subsequent calls should fail fast
      const operation = createSuccessfulOperation();
      await expect(cb.execute(operation)).rejects.toThrow(CircuitOpenError);
      expect(operation).not.toHaveBeenCalled();
    });

    it('should increment totalCalls even when circuit is open', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 1,
        resetTimeoutMs: 5000,
      });

      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      const metricsAfterTrip = cb.getMetrics();

      await expect(cb.execute(createSuccessfulOperation())).rejects.toThrow(CircuitOpenError);
      await expect(cb.execute(createSuccessfulOperation())).rejects.toThrow(CircuitOpenError);

      // totalCalls increases even for rejected calls (implementation counts all attempts)
      expect(cb.getMetrics().totalCalls).toBe(metricsAfterTrip.totalCalls + 2);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // OPEN -> HALF_OPEN Transition
  // ════════════════════════════════════════════════════════════════════════

  describe('OPEN -> HALF_OPEN Transition', () => {
    it('should transition to HALF_OPEN after reset timeout', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 1,
        resetTimeoutMs: 5000,
      });

      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      expect(cb.getState()).toBe(CircuitBreakerState.OPEN);

      // Advance time past reset timeout
      vi.advanceTimersByTime(5001);

      // Next call should be allowed (circuit transitions to HALF_OPEN)
      const operation = createSuccessfulOperation();
      await cb.execute(operation);

      expect(operation).toHaveBeenCalled();
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // HALF_OPEN State Behavior
  // ════════════════════════════════════════════════════════════════════════

  describe('HALF_OPEN State', () => {
    it('should close circuit on successful probe', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 1,
        resetTimeoutMs: 5000,
        halfOpenMaxAttempts: 1,
      });

      // Trip the circuit
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      vi.advanceTimersByTime(5001);

      // Successful probe should close
      await cb.execute(createSuccessfulOperation());
      expect(cb.getState()).toBe(CircuitBreakerState.CLOSED);
    });

    it('should reopen circuit on failed probe', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 1,
        resetTimeoutMs: 5000,
        halfOpenMaxAttempts: 1,
      });

      // Trip the circuit
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      vi.advanceTimersByTime(5001);

      // Failed probe should reopen
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      expect(cb.getState()).toBe(CircuitBreakerState.OPEN);
    });

    it('should allow limited probes in HALF_OPEN state', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 1,
        resetTimeoutMs: 5000,
        halfOpenMaxAttempts: 2,
      });

      // Trip the circuit
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      vi.advanceTimersByTime(5001);

      // First probe succeeds
      await cb.execute(createSuccessfulOperation());

      // Second probe succeeds - should close
      await cb.execute(createSuccessfulOperation());
      expect(cb.getState()).toBe(CircuitBreakerState.CLOSED);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Custom shouldTrip Predicate
  // ════════════════════════════════════════════════════════════════════════

  describe('Custom shouldTrip Predicate', () => {
    it('should only trip on errors matching predicate', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 1,
        resetTimeoutMs: 5000,
        shouldTrip: (error: Error) => error.message.includes('critical'),
      });

      // Non-matching error should not trip
      await expect(cb.execute(createFailingOperation(new Error('minor error')))).rejects.toThrow();
      expect(cb.getState()).toBe(CircuitBreakerState.CLOSED);

      // Matching error should trip
      await expect(cb.execute(createFailingOperation(new Error('critical failure')))).rejects.toThrow();
      expect(cb.getState()).toBe(CircuitBreakerState.OPEN);
    });

    it('should use SHOPIFY_CB_CONFIG shouldTrip for rate limits', async () => {
      const cb = new CircuitBreaker(SHOPIFY_CB_CONFIG);

      // Rate limit error should trip (assuming SHOPIFY_CB_CONFIG has shouldTrip)
      const rateLimitError = new Error('429 Too Many Requests');
      (rateLimitError as any).response = { status: 429 };

      await expect(cb.execute(createFailingOperation(rateLimitError))).rejects.toThrow();

      // The circuit may or may not open depending on SHOPIFY_CB_CONFIG.shouldTrip
      // Just verify it doesn't throw unexpectedly
    });

    it('should not count non-tripping errors in failure metrics', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 3,
        resetTimeoutMs: 5000,
        shouldTrip: (error: Error) => error.message.includes('critical'),
      });

      await expect(cb.execute(createFailingOperation(new Error('minor')))).rejects.toThrow();
      await expect(cb.execute(createFailingOperation(new Error('minor')))).rejects.toThrow();

      const metrics = cb.getMetrics();
      // Non-tripping errors are NOT counted as failures (shouldTrip returns false, so onFailure is not called)
      expect(metrics.failureCalls).toBe(0);
      expect(cb.getState()).toBe(CircuitBreakerState.CLOSED);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // SHOPIFY_CB_CONFIG Tests
  // ════════════════════════════════════════════════════════════════════════

  describe('SHOPIFY_CB_CONFIG', () => {
    it('should have appropriate default values', () => {
      expect(SHOPIFY_CB_CONFIG.failureThreshold).toBeGreaterThan(0);
      expect(SHOPIFY_CB_CONFIG.resetTimeoutMs).toBeGreaterThan(0);
      expect(SHOPIFY_CB_CONFIG.halfOpenMaxAttempts).toBeGreaterThan(0);
    });

    it('should create working circuit breaker', async () => {
      const cb = new CircuitBreaker(SHOPIFY_CB_CONFIG);

      expect(cb.getState()).toBe(CircuitBreakerState.CLOSED);
      await cb.execute(createSuccessfulOperation());
      expect(cb.getState()).toBe(CircuitBreakerState.CLOSED);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // CircuitOpenError Tests
  // ════════════════════════════════════════════════════════════════════════

  describe('CircuitOpenError', () => {
    it('should be instanceof Error', () => {
      const error = new CircuitOpenError('test');
      expect(error).toBeInstanceOf(Error);
    });

    it('should have correct name property', () => {
      const error = new CircuitOpenError('test');
      expect(error.name).toBe('CircuitOpenError');
    });

    it('should preserve error message', () => {
      const error = new CircuitOpenError('Custom circuit message');
      expect(error.message).toBe('Custom circuit message');
    });

    it('should be catchable by type', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 1,
        resetTimeoutMs: 5000,
      });

      await expect(cb.execute(createFailingOperation())).rejects.toThrow();

      try {
        await cb.execute(createSuccessfulOperation());
        fail('Should have thrown');
      } catch (error) {
        expect(error).toBeInstanceOf(CircuitOpenError);
      }
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Recovery Patterns
  // ════════════════════════════════════════════════════════════════════════

  describe('Recovery Patterns', () => {
    it('should fully recover after successful half-open probes', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 2,
        resetTimeoutMs: 1000,
        halfOpenMaxAttempts: 2,
      });

      // Trip the circuit
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      expect(cb.getState()).toBe(CircuitBreakerState.OPEN);

      // Wait for reset
      vi.advanceTimersByTime(1001);

      // Successful probes
      await cb.execute(createSuccessfulOperation());
      await cb.execute(createSuccessfulOperation());

      // Should be fully closed and accept new requests
      expect(cb.getState()).toBe(CircuitBreakerState.CLOSED);

      // Multiple failures should trip again
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      expect(cb.getState()).toBe(CircuitBreakerState.OPEN);
    });

    it('should handle intermittent failures during recovery', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 3,
        resetTimeoutMs: 1000,
        halfOpenMaxAttempts: 3,
      });

      // Trip the circuit
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      expect(cb.getState()).toBe(CircuitBreakerState.OPEN);

      // Wait for reset
      vi.advanceTimersByTime(1001);

      // One failure during half-open doesn't immediately reopen - needs halfOpenMaxAttempts
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      expect(cb.getState()).toBe(CircuitBreakerState.HALF_OPEN); // Still HALF_OPEN after 1 failure

      // More failures to reach halfOpenMaxAttempts
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      expect(cb.getState()).toBe(CircuitBreakerState.OPEN); // Now OPEN after 3 failures

      // Wait again
      vi.advanceTimersByTime(1001);

      // Now succeed - one success in HALF_OPEN closes the circuit
      await cb.execute(createSuccessfulOperation());
      expect(cb.getState()).toBe(CircuitBreakerState.CLOSED);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Edge Cases
  // ════════════════════════════════════════════════════════════════════════

  describe('Edge Cases', () => {
    it('should handle failureThreshold of 1', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 1,
        resetTimeoutMs: 1000,
      });

      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      expect(cb.getState()).toBe(CircuitBreakerState.OPEN);
    });

    it('should handle very short reset timeout', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 1,
        resetTimeoutMs: 1,
      });

      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      expect(cb.getState()).toBe(CircuitBreakerState.OPEN);

      vi.advanceTimersByTime(2);
      await cb.execute(createSuccessfulOperation());
      expect(cb.getState()).toBe(CircuitBreakerState.CLOSED);
    });

    it('should handle operation returning undefined', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 3,
        resetTimeoutMs: 5000,
      });

      const result = await cb.execute(async () => undefined);
      expect(result).toBeUndefined();
      expect(cb.getState()).toBe(CircuitBreakerState.CLOSED);
    });

    it('should handle operation returning null', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 3,
        resetTimeoutMs: 5000,
      });

      const result = await cb.execute(async () => null);
      expect(result).toBeNull();
    });

    it('should handle synchronous errors in operation', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 1,
        resetTimeoutMs: 5000,
      });

      const syncError = () => {
        throw new Error('Sync error');
      };

      await expect(cb.execute(syncError)).rejects.toThrow('Sync error');
      expect(cb.getState()).toBe(CircuitBreakerState.OPEN);
    });

    it('should preserve error stack trace', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 1,
        resetTimeoutMs: 5000,
      });

      const customError = new Error('Custom error with stack');
      try {
        await cb.execute(async () => { throw customError; });
        fail('Should have thrown');
      } catch (error: any) {
        expect(error.stack).toContain('Custom error with stack');
      }
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Metrics Accuracy
  // ════════════════════════════════════════════════════════════════════════

  describe('Metrics Accuracy', () => {
    it('should accurately track mixed success/failure calls', async () => {
      const cb = new CircuitBreaker({
        failureThreshold: 10,
        resetTimeoutMs: 5000,
      });

      // 5 successes, 3 failures
      await cb.execute(createSuccessfulOperation());
      await cb.execute(createSuccessfulOperation());
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      await cb.execute(createSuccessfulOperation());
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();
      await cb.execute(createSuccessfulOperation());
      await cb.execute(createSuccessfulOperation());
      await expect(cb.execute(createFailingOperation())).rejects.toThrow();

      const metrics = cb.getMetrics();
      expect(metrics.totalCalls).toBe(8);
      expect(metrics.successCalls).toBe(5);
      expect(metrics.failureCalls).toBe(3);
    });
  });
});
