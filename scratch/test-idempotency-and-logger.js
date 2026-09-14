const { StructuredTraceLogger } = require('../packages/telemetry/dist/logger');
const { IdempotencyInterceptor } = require('../packages/telemetry/dist/idempotency.interceptor');
const { of, throwError } = require('rxjs');

async function testLogger() {
  console.log('=== [1/2] TESTING STRUCTURED TRACE LOGGER ===');
  process.env.LOG_FORMAT = 'json';
  const logger = new StructuredTraceLogger('test-service');

  console.log('Logger output:');
  logger.log('Hello from StructuredTraceLogger with trace context', 'TestContext');
  logger.warn('This is a test warning');
  logger.error('This is a test error', new Error('Sample Error Stack').stack, 'TestContext');
  console.log('Logger test completed successfully!\n');
}

async function testIdempotency() {
  console.log('=== [2/2] TESTING IDEMPOTENCY INTERCEPTOR ===');
  const interceptor = new IdempotencyInterceptor();

  let executionCount = 0;
  const mockHandler = {
    handle: () => {
      executionCount++;
      return of({
        orderId: 'ord_9999',
        status: 'CONFIRMED',
        total: '199.99',
        executionCount,
      });
    },
  };

  const headers = {};
  const mockContext = (key) => ({
    switchToHttp: () => ({
      getRequest: () => ({
        headers: key ? { 'idempotency-key': key } : {},
      }),
      getResponse: () => ({
        setHeader: (name, val) => {
          headers[name] = val;
        },
      }),
    }),
  });

  const testKey = 'test-idempotency-key-' + Date.now();

  // Call 1: New request
  console.log('--- Call 1: Initial request with key ---');
  const res1 = await new Promise((resolve, reject) => {
    interceptor.intercept(mockContext(testKey), mockHandler).subscribe({
      next: resolve,
      error: reject,
    });
  });
  console.log('Call 1 Result:', res1);
  console.log('Handler execution count:', executionCount); // should be 1

  // Call 2: Replayed request with same key
  console.log('--- Call 2: Replaying request with same key ---');
  const res2 = await new Promise((resolve, reject) => {
    interceptor.intercept(mockContext(testKey), mockHandler).subscribe({
      next: resolve,
      error: reject,
    });
  });
  console.log('Call 2 Result:', res2);
  console.log('Handler execution count after replay:', executionCount); // should STILL be 1!
  console.log('Headers attached:', headers);

  if (executionCount === 1 && headers['X-Idempotent-Replayed'] === 'true') {
    console.log('>>> IDEMPOTENCY TEST PASSED: Cached response was replayed without re-executing handler!');
  } else {
    throw new Error('Idempotency test failed: Handler was re-executed or header missing!');
  }
}

async function main() {
  await testLogger();
  await testIdempotency();
  console.log('\n========================================');
  console.log('ALL PHASE 4 VERIFICATION TESTS PASSED!');
  console.log('========================================');
  process.exit(0);
}

main().catch((err) => {
  console.error('Test failed with error:', err);
  process.exit(1);
});
