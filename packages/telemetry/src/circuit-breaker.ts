export enum CircuitState {
  CLOSED = 'CLOSED',
  OPEN = 'OPEN',
  HALF_OPEN = 'HALF_OPEN',
}

export interface CircuitBreakerOptions {
  /**
   * Number of failures before tripping the circuit. Default: 3
   */
  failureThreshold?: number;
  /**
   * Cooldown time in milliseconds before transitioning from OPEN to HALF_OPEN. Default: 10000 (10s)
   */
  recoveryTimeout?: number;
  /**
   * Optional fallback function when circuit is open or execution fails.
   */
  fallback?: () => Promise<any> | any;
}

export class CircuitBreakerOpenException extends Error {
  constructor(public readonly serviceName: string) {
    super(
      `Circuit breaker for service "${serviceName}" is OPEN. Request rejected to prevent cascading failure.`,
    );
    this.name = 'CircuitBreakerOpenException';
  }
}

export class CircuitBreaker {
  private state: CircuitState = CircuitState.CLOSED;
  private failureCount = 0;
  private nextAttempt = 0;

  constructor(
    public readonly name: string,
    private readonly options: CircuitBreakerOptions = {},
  ) {}

  public getState(): CircuitState {
    if (this.state === CircuitState.OPEN && Date.now() >= this.nextAttempt) {
      this.state = CircuitState.HALF_OPEN;
    }
    return this.state;
  }

  public getFailureCount(): number {
    return this.failureCount;
  }

  async execute<T>(action: () => Promise<T>): Promise<T> {
    const currentState = this.getState();

    if (currentState === CircuitState.OPEN) {
      if (this.options.fallback) {
        return this.options.fallback();
      }
      throw new CircuitBreakerOpenException(this.name);
    }

    try {
      const result = await action();
      this.onSuccess();
      return result;
    } catch (error) {
      this.onFailure();
      if (this.options.fallback) {
        return this.options.fallback();
      }
      throw error;
    }
  }

  private onSuccess(): void {
    this.failureCount = 0;
    this.state = CircuitState.CLOSED;
  }

  private onFailure(): void {
    this.failureCount += 1;
    const threshold = this.options.failureThreshold ?? 3;
    const timeout = this.options.recoveryTimeout ?? 10000;

    if (this.state === CircuitState.HALF_OPEN || this.failureCount >= threshold) {
      this.state = CircuitState.OPEN;
      this.nextAttempt = Date.now() + timeout;
    }
  }

  public reset(): void {
    this.failureCount = 0;
    this.state = CircuitState.CLOSED;
    this.nextAttempt = 0;
  }
}
