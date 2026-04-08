/**
 * Circuit Breaker Pattern Implementation
 *
 * Implements the circuit breaker pattern for fault tolerance and graceful degradation.
 * States: CLOSED (normal) -> OPEN (failing) -> HALF_OPEN (testing recovery) -> CLOSED
 */

export enum CircuitBreakerState {
  CLOSED = "CLOSED",
  OPEN = "OPEN",
  HALF_OPEN = "HALF_OPEN",
}

export interface CircuitBreakerConfig {
  failureThreshold: number;
  resetTimeoutMs: number;
  halfOpenMaxAttempts: number;
  /**
   * Optional predicate to decide if an error should trip the circuit.
   * Return `true` to count the error as a circuit-breaking failure.
   * Return `false` to rethrow without affecting circuit state (e.g. 429 rate limits).
   * Defaults to treating all errors as failures.
   */
  shouldTrip?: (error: unknown) => boolean;
}

export interface CircuitBreakerMetrics {
  totalCalls: number;
  successCalls: number;
  failureCalls: number;
  lastFailureTime: number | null;
  state: CircuitBreakerState;
}

export class CircuitOpenError extends Error {
  constructor(message: string = "Circuit breaker is OPEN") {
    super(message);
    this.name = "CircuitOpenError";
  }
}

/**
 * Optional Redis-backed state sync interface.
 * When provided, circuit state is persisted to Redis so all instances share it.
 */
export interface CircuitBreakerStateStore {
  getState(name: string): Promise<{ state: CircuitBreakerState; lastFailureTime: number | null; consecutiveFailures: number } | null>;
  setState(name: string, data: { state: CircuitBreakerState; lastFailureTime: number | null; consecutiveFailures: number }, ttlSeconds: number): Promise<void>;
}

export class CircuitBreaker {
  private config: CircuitBreakerConfig;
  private state: CircuitBreakerState = CircuitBreakerState.CLOSED;
  private consecutiveFailures: number = 0;
  private lastFailureTime: number | null = null;
  private halfOpenAttempts: number = 0;
  private totalCalls: number = 0;
  private successCalls: number = 0;
  private failureCalls: number = 0;
  private stateStore: CircuitBreakerStateStore | null = null;
  private name: string;

  constructor(config: CircuitBreakerConfig, name = "default", stateStore?: CircuitBreakerStateStore) {
    this.config = config;
    this.name = name;
    this.stateStore = stateStore || null;
  }

  /** Sync state from Redis (call on startup or periodically). */
  async syncFromStore(): Promise<void> {
    if (!this.stateStore) return;
    try {
      const persisted = await this.stateStore.getState(this.name);
      if (persisted) {
        this.state = persisted.state;
        this.lastFailureTime = persisted.lastFailureTime;
        this.consecutiveFailures = persisted.consecutiveFailures;
      }
    } catch {
      // Non-critical — fall back to local state
    }
  }

  private async persistState(): Promise<void> {
    if (!this.stateStore) return;
    try {
      const ttl = Math.ceil(this.config.resetTimeoutMs / 1000) * 3; // 3x reset timeout
      await this.stateStore.setState(this.name, {
        state: this.state,
        lastFailureTime: this.lastFailureTime,
        consecutiveFailures: this.consecutiveFailures,
      }, ttl);
    } catch {
      // Non-critical
    }
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    this.totalCalls++;

    // Check if we should transition from OPEN to HALF_OPEN
    if (this.state === CircuitBreakerState.OPEN) {
      if (
        this.lastFailureTime &&
        Date.now() - this.lastFailureTime >= this.config.resetTimeoutMs
      ) {
        this.state = CircuitBreakerState.HALF_OPEN;
        this.halfOpenAttempts = 0;
      } else {
        this.failureCalls++;
        throw new CircuitOpenError(
          `Circuit breaker is OPEN. Will retry in ${
            this.config.resetTimeoutMs -
            (Date.now() - (this.lastFailureTime || Date.now()))
          }ms`
        );
      }
    }

    try {
      const result = await fn();
      this.onSuccess();
      this.successCalls++;
      return result;
    } catch (error) {
      // If a shouldTrip predicate is configured and says "don't trip",
      // rethrow the error without counting it as a circuit-breaking failure.
      // This keeps 429 rate-limit responses from opening the circuit.
      if (this.config.shouldTrip && !this.config.shouldTrip(error)) {
        throw error;
      }
      this.onFailure();
      this.failureCalls++;
      throw error;
    }
  }

  private onSuccess(): void {
    this.consecutiveFailures = 0;

    if (this.state === CircuitBreakerState.HALF_OPEN) {
      this.state = CircuitBreakerState.CLOSED;
      this.persistState().catch(() => {});
    }
  }

  private onFailure(): void {
    this.consecutiveFailures++;
    this.lastFailureTime = Date.now();
    let stateChanged = false;

    if (this.state === CircuitBreakerState.HALF_OPEN) {
      this.halfOpenAttempts++;
      if (this.halfOpenAttempts >= this.config.halfOpenMaxAttempts) {
        this.state = CircuitBreakerState.OPEN;
        stateChanged = true;
      }
    } else if (
      this.state === CircuitBreakerState.CLOSED &&
      this.consecutiveFailures >= this.config.failureThreshold
    ) {
      this.state = CircuitBreakerState.OPEN;
      stateChanged = true;
    }

    if (stateChanged) {
      this.persistState().catch(() => {});
    }
  }

  getState(): CircuitBreakerState {
    return this.state;
  }

  getMetrics(): CircuitBreakerMetrics {
    return {
      totalCalls: this.totalCalls,
      successCalls: this.successCalls,
      failureCalls: this.failureCalls,
      lastFailureTime: this.lastFailureTime,
      state: this.state,
    };
  }

  reset(): void {
    this.state = CircuitBreakerState.CLOSED;
    this.consecutiveFailures = 0;
    this.lastFailureTime = null;
    this.halfOpenAttempts = 0;
    this.totalCalls = 0;
    this.successCalls = 0;
    this.failureCalls = 0;
  }
}

/**
 * Default Shopify circuit breaker config.
 * 5 failures → OPEN, 30s timeout → HALF_OPEN, 2 half-open attempts to recover.
 */
export const SHOPIFY_CB_CONFIG: CircuitBreakerConfig = {
  failureThreshold: 5,
  resetTimeoutMs: 30000,
  halfOpenMaxAttempts: 2,
};
