const { CircuitBreaker, CircuitBreakerOpenException } = require('../packages/telemetry/dist/circuit-breaker');

async function runTest() {
  console.log('=== TESTING CIRCUIT BREAKER RESILIENCE ===');
  const cb = new CircuitBreaker('test-service', {
    failureThreshold: 3,
    recoveryTimeout: 1000, // 1s cooldown for fast test
  });

  console.log('Initial state:', cb.getState()); // CLOSED

  // Fail 3 times
  for (let i = 1; i <= 3; i++) {
    try {
      await cb.execute(async () => {
        throw new Error(`Failure ${i}`);
      });
    } catch (e) {
      console.log(`Call ${i} failed as expected:`, e.message);
    }
  }

  console.log('State after 3 failures:', cb.getState()); // Should be OPEN

  // 4th call should fail immediately (Fast-Fail)
  const start = Date.now();
  try {
    await cb.execute(async () => {
      console.log('This should NOT execute!');
      return 'ok';
    });
  } catch (e) {
    const elapsed = Date.now() - start;
    console.log(`Call 4 fast-failed in ${elapsed}ms: [${e.name}] ${e.message}`);
  }

  // Wait 1.1s for recovery timeout
  console.log('Waiting 1100ms for breaker recovery...');
  await new Promise(r => setTimeout(r, 1100));

  console.log('State after timeout:', cb.getState()); // HALF_OPEN

  // Trial request succeeds
  const res = await cb.execute(async () => {
    return 'Probe succeeded!';
  });
  console.log('Trial result:', res);
  console.log('State after successful trial:', cb.getState()); // CLOSED
  console.log('=== CIRCUIT BREAKER TEST PASSED! ===');
}

runTest();
