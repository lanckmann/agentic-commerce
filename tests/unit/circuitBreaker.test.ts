/**
 * Unit tests for Circuit Breaker pattern implementation
 * Tests the actual implementation from src/lib/circuitBreaker.ts
 * @vitest-environment node
 */

import { vi, describe, it, test, expect, beforeEach, afterEach } from "vitest";
import {
  CircuitBreaker,
  CircuitBreakerState,
  CircuitOpenError,
  type CircuitBreakerConfig,
} from "../../src/lib/circuitBreaker.js";

describe('Circuit Breaker Unit Tests', () => {
  let circuitBreaker: CircuitBreaker;

  beforeEach(() => {
    circuitBreaker = new CircuitBreaker({
      failureThreshold: 3,
      resetTimeoutMs: 100,
      halfOpenMaxAttempts: 2,
    });
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('CLOSED state', () => {
    it('should execute function in CLOSED state', async () => {
      const mockFn = vi.fn().mockResolvedValueOnce('success');

      const result = await circuitBreaker.execute(mockFn);

      expect(result).toBe('success');
      expect(mockFn).toHaveBeenCalledTimes(1);
      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.CLOSED);
    });

    it('should allow multiple successful executions in CLOSED state', async () => {
      const mockFn = vi.fn().mockResolvedValue('success');

      for (let i = 0; i < 5; i++) {
        await circuitBreaker.execute(mockFn);
      }

      expect(mockFn).toHaveBeenCalledTimes(5);
      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.CLOSED);
    });

    it('should reset failure count on success', async () => {
      const mockFn = vi.fn();
      mockFn.mockRejectedValueOnce(new Error('fail1'));
      mockFn.mockRejectedValueOnce(new Error('fail2'));
      mockFn.mockResolvedValueOnce('success');
      mockFn.mockResolvedValueOnce('success2');

      await expect(circuitBreaker.execute(mockFn)).rejects.toThrow('fail1');
      await expect(circuitBreaker.execute(mockFn)).rejects.toThrow('fail2');
      await expect(circuitBreaker.execute(mockFn)).resolves.toBe('success');

      // Failure count should be reset
      await expect(circuitBreaker.execute(mockFn)).resolves.toBe('success2');
      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.CLOSED);
    });
  });

  describe('Transition from CLOSED to OPEN', () => {
    it('should open circuit after threshold failures', async () => {
      const mockFn = vi.fn()
        .mockRejectedValue(new Error('failure'));

      for (let i = 0; i < 3; i++) {
        await expect(circuitBreaker.execute(mockFn)).rejects.toThrow('failure');
      }

      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.OPEN);
      expect(mockFn).toHaveBeenCalledTimes(3);
    });

    it('should not open circuit before threshold', async () => {
      const mockFn = vi.fn()
        .mockRejectedValue(new Error('failure'));

      // Fail twice (below threshold of 3)
      await expect(circuitBreaker.execute(mockFn)).rejects.toThrow('failure');
      await expect(circuitBreaker.execute(mockFn)).rejects.toThrow('failure');

      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.CLOSED);
    });
  });

  describe('OPEN state', () => {
    it('should reject immediately in OPEN state', async () => {
      const mockFn = vi.fn()
        .mockRejectedValue(new Error('failure'));

      // Open the circuit
      for (let i = 0; i < 3; i++) {
        await expect(circuitBreaker.execute(mockFn)).rejects.toThrow('failure');
      }

      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.OPEN);

      // Should reject without calling the function
      const failFn = vi.fn().mockResolvedValue('success');
      await expect(circuitBreaker.execute(failFn)).rejects.toBeInstanceOf(CircuitOpenError);
      expect(failFn).not.toHaveBeenCalled();
    });

    it('should reject all subsequent calls while OPEN', async () => {
      const mockFn = vi.fn()
        .mockRejectedValue(new Error('failure'));

      // Open the circuit
      for (let i = 0; i < 3; i++) {
        await expect(circuitBreaker.execute(mockFn)).rejects.toThrow('failure');
      }

      // Try multiple times while open
      for (let i = 0; i < 5; i++) {
        await expect(circuitBreaker.execute(vi.fn().mockResolvedValue('ok')))
          .rejects.toBeInstanceOf(CircuitOpenError);
      }
    });
  });

  describe('Transition from OPEN to HALF_OPEN', () => {
    it('should transition to HALF_OPEN after resetTimeoutMs', async () => {
      const mockFn = vi.fn()
        .mockRejectedValue(new Error('failure'));

      // Open the circuit
      for (let i = 0; i < 3; i++) {
        await expect(circuitBreaker.execute(mockFn)).rejects.toThrow('failure');
      }

      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.OPEN);

      // Wait for reset timeout
      vi.advanceTimersByTime(100);

      // Next call should transition to HALF_OPEN and succeed, closing the circuit
      const successFn = vi.fn().mockResolvedValue('success');
      const result = await circuitBreaker.execute(successFn);

      expect(result).toBe('success');
      // Actual implementation closes on first success in HALF_OPEN
      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.CLOSED);
    });

    it('should not transition to HALF_OPEN before resetTimeoutMs', async () => {
      const mockFn = vi.fn()
        .mockRejectedValue(new Error('failure'));

      // Open the circuit
      for (let i = 0; i < 3; i++) {
        await expect(circuitBreaker.execute(mockFn)).rejects.toThrow('failure');
      }

      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.OPEN);

      // Advance less than reset timeout
      vi.advanceTimersByTime(50);

      // Should still be rejected
      await expect(circuitBreaker.execute(vi.fn().mockResolvedValue('ok')))
        .rejects.toBeInstanceOf(CircuitOpenError);

      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.OPEN);
    });
  });

  describe('HALF_OPEN state', () => {
    it('should close circuit on successful execution in HALF_OPEN', async () => {
      const mockFn = vi.fn()
        .mockRejectedValue(new Error('failure'));

      // Open the circuit
      for (let i = 0; i < 3; i++) {
        await expect(circuitBreaker.execute(mockFn)).rejects.toThrow('failure');
      }

      // Transition to HALF_OPEN
      vi.advanceTimersByTime(100);
      const successFn = vi.fn().mockResolvedValue('success');

      // First success should close the circuit (actual implementation behavior)
      await circuitBreaker.execute(successFn);
      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.CLOSED);
    });

    it('should reopen on failure in HALF_OPEN after max attempts', async () => {
      const mockFn = vi.fn()
        .mockRejectedValue(new Error('failure'));

      // Open the circuit
      for (let i = 0; i < 3; i++) {
        await expect(circuitBreaker.execute(mockFn)).rejects.toThrow('failure');
      }

      // Transition to HALF_OPEN
      vi.advanceTimersByTime(100);

      // Fail in HALF_OPEN - needs halfOpenMaxAttempts (2) failures to reopen
      const failFn = vi.fn()
        .mockRejectedValue(new Error('failure in half-open'));
      await expect(circuitBreaker.execute(failFn)).rejects.toThrow('failure in half-open');
      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.HALF_OPEN); // Still HALF_OPEN after 1 failure

      await expect(circuitBreaker.execute(failFn)).rejects.toThrow('failure in half-open');
      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.OPEN); // Now OPEN after 2 failures
    });

    it('should close on first success in HALF_OPEN (actual implementation)', async () => {
      const mockFn = vi.fn()
        .mockRejectedValue(new Error('failure'));

      // Open the circuit
      for (let i = 0; i < 3; i++) {
        await expect(circuitBreaker.execute(mockFn)).rejects.toThrow('failure');
      }

      // Transition to HALF_OPEN
      vi.advanceTimersByTime(100);
      const successFn = vi.fn().mockResolvedValue('success');

      // One success should close (actual implementation behavior)
      await circuitBreaker.execute(successFn);
      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.CLOSED);
    });
  });

  describe('Failure count management', () => {
    it('should reset failure count on success in CLOSED state', async () => {
      const mockFn = vi.fn();

      // Two failures
      mockFn.mockRejectedValueOnce(new Error('fail1'));
      mockFn.mockRejectedValueOnce(new Error('fail2'));

      await expect(circuitBreaker.execute(mockFn)).rejects.toThrow('fail1');
      await expect(circuitBreaker.execute(mockFn)).rejects.toThrow('fail2');

      // Success should reset
      mockFn.mockResolvedValueOnce('success');
      await circuitBreaker.execute(mockFn);

      // Now need 3 more failures to open (not 1)
      mockFn.mockRejectedValue(new Error('fail'));

      for (let i = 0; i < 3; i++) {
        await expect(circuitBreaker.execute(mockFn)).rejects.toThrow('fail');
      }

      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.OPEN);
    });
  });

  describe('reset()', () => {
    it('should reset circuit to CLOSED', async () => {
      const mockFn = vi.fn()
        .mockRejectedValue(new Error('failure'));

      // Open the circuit
      for (let i = 0; i < 3; i++) {
        await expect(circuitBreaker.execute(mockFn)).rejects.toThrow('failure');
      }

      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.OPEN);

      // Reset
      circuitBreaker.reset();

      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.CLOSED);
    });

    it('should allow execution after reset', async () => {
      const mockFn = vi.fn()
        .mockRejectedValue(new Error('failure'));

      // Open the circuit
      for (let i = 0; i < 3; i++) {
        await expect(circuitBreaker.execute(mockFn)).rejects.toThrow('failure');
      }

      circuitBreaker.reset();

      // Should be able to execute now
      const successFn = vi.fn().mockResolvedValue('success');
      const result = await circuitBreaker.execute(successFn);

      expect(result).toBe('success');
      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.CLOSED);
    });
  });

  describe('Edge cases', () => {
    it('should handle async errors correctly', async () => {
      const mockFn = vi.fn()
        .mockRejectedValue(new Error('async error'));

      await expect(circuitBreaker.execute(mockFn)).rejects.toThrow('async error');
      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.CLOSED);
    });

    it('should handle synchronous throws in async function', async () => {
      const mockFn = vi.fn()
        .mockImplementation(() => {
          throw new Error('sync error in async');
        });

      await expect(circuitBreaker.execute(mockFn)).rejects.toThrow('sync error in async');
      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.CLOSED);
    });

    it('should handle consecutive failures correctly', async () => {
      const mockFn = vi.fn()
        .mockRejectedValue(new Error('failure'));

      // Three quick consecutive failures
      for (let i = 0; i < 3; i++) {
        await expect(circuitBreaker.execute(mockFn)).rejects.toThrow('failure');
      }

      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.OPEN);
      expect(mockFn).toHaveBeenCalledTimes(3);
    });

    it('should track timing correctly with fake timers', async () => {
      const mockFn = vi.fn()
        .mockRejectedValue(new Error('failure'));

      // Open the circuit
      for (let i = 0; i < 3; i++) {
        await expect(circuitBreaker.execute(mockFn)).rejects.toThrow('failure');
      }

      // Should still be open
      vi.advanceTimersByTime(50);
      await expect(circuitBreaker.execute(vi.fn().mockResolvedValue('ok')))
        .rejects.toBeInstanceOf(CircuitOpenError);

      // After timeout, should transition to HALF_OPEN and close on success
      vi.advanceTimersByTime(50); // Total: 100ms
      const successFn = vi.fn().mockResolvedValue('success');
      await circuitBreaker.execute(successFn);
      expect(circuitBreaker.getState()).toBe(CircuitBreakerState.CLOSED);
    });
  });
});
