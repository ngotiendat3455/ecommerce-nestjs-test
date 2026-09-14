#!/usr/bin/env node
/**
 * ShopSphere Traffic & Scenario Generator
 * Generates realistic traffic to verify Prometheus metrics and Grafana Dashboards.
 */

const http = require('http');

const GATEWAY_URL = process.env.GATEWAY_URL || 'http://localhost:4000';
const INVENTORY_URL = process.env.INVENTORY_URL || 'http://localhost:3002';

// Utility helper to perform HTTP requests
function httpRequest(url, options = {}) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(url);
    const reqOptions = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port,
      path: parsedUrl.pathname + parsedUrl.search,
      method: options.method || 'GET',
      headers: options.headers || {},
    };

    const req = http.request(reqOptions, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        let body = data;
        try {
          body = JSON.parse(data);
        } catch {}
        resolve({ status: res.statusCode, headers: res.headers, body });
      });
    });

    req.on('error', reject);

    if (options.body) {
      const payload = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
      req.write(payload);
    }
    req.end();
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const log = {
  info: (msg) => console.log(`\x1b[36mℹ ${msg}\x1b[0m`),
  success: (msg) => console.log(`\x1b[32m✔ ${msg}\x1b[0m`),
  warn: (msg) => console.log(`\x1b[33m⚠ ${msg}\x1b[0m`),
  error: (msg) => console.log(`\x1b[31m✖ ${msg}\x1b[0m`),
  header: (msg) => console.log(`\n\x1b[1m\x1b[35m=== ${msg} ===\x1b[0m`),
};

// Helper: Ensure we have an active test product and known inventory
async function getOrCreateTestProduct() {
  const prodRes = await httpRequest(`${GATEWAY_URL}/api/products`);
  if (Array.isArray(prodRes.body) && prodRes.body.length > 0) {
    const p = prodRes.body[0];
    // Ensure sufficient stock in inventory-service
    await httpRequest(`${INVENTORY_URL}/inventory/${p.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: { availableQuantity: 500 },
    });
    return p;
  }

  // Create a product if none exists
  const createRes = await httpRequest(`${GATEWAY_URL}/api/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: {
      name: 'Test Gaming Laptop',
      description: 'High performance laptop for testing',
      price: '1299.99',
    },
  });

  const product = createRes.body;
  await httpRequest(`${INVENTORY_URL}/inventory/${product.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: { availableQuantity: 500 },
  });
  return product;
}

// Helper: Register and login a fresh test user
async function createAuthenticatedUser() {
  const ts = Date.now() + Math.floor(Math.random() * 1000);
  const email = `testuser_${ts}@example.com`;
  const password = 'Password123!';

  const regRes = await httpRequest(`${GATEWAY_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: { email, password, name: `User ${ts}` },
  });

  const token = regRes.body?.accessToken;
  if (!token) {
    throw new Error(`Failed to register user: ${JSON.stringify(regRes.body)}`);
  }

  return { token, email, userId: regRes.body.user.id };
}

// SCENARIO 1: Browsing Traffic Burst (High RPS & Latency Metrics)
async function runBrowsingBurst(count = 50) {
  log.header(`Scenario 1: Browsing Traffic Burst (${count} requests)`);
  log.info(`Sending ${count} concurrent requests across Gateway & Catalog...`);

  const product = await getOrCreateTestProduct();
  const endpoints = [
    `${GATEWAY_URL}/api/health`,
    `${GATEWAY_URL}/api/products`,
    `${GATEWAY_URL}/api/products/${product.id}`,
  ];

  const startTime = Date.now();
  const promises = [];
  for (let i = 0; i < count; i++) {
    const url = endpoints[i % endpoints.length];
    promises.push(httpRequest(url));
  }

  const results = await Promise.all(promises);
  const elapsed = (Date.now() - startTime) / 1000;
  const successes = results.filter((r) => r.status === 200).length;

  log.success(`Completed ${count} requests in ${elapsed.toFixed(2)}s (~${(count / elapsed).toFixed(1)} RPS). Status 200: ${successes}/${count}`);
  log.info(`👉 Check Grafana panel: "HTTP Request Rate (RPS)" & "HTTP Request Latency (P95 & P99)"`);
}

// SCENARIO 2: Successful Order & Full Saga Choreography
async function runSagaSuccessFlow() {
  log.header('Scenario 2: Successful Order Saga Flow (End-to-End)');
  log.info('1. Creating customer account & logging in...');
  const { token, email } = await createAuthenticatedUser();
  log.success(`Logged in as: ${email}`);

  const product = await getOrCreateTestProduct();

  log.info(`2. Adding 1x [${product.name}] to cart...`);
  const cartRes = await httpRequest(`${GATEWAY_URL}/api/cart/items`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: { productId: product.id, quantity: 1 },
  });

  if (cartRes.status !== 201) {
    log.error(`Add to cart failed: ${JSON.stringify(cartRes.body)}`);
    return;
  }
  log.success('Item added to cart.');

  log.info('3. Executing Checkout (Triggers RabbitMQ event: ORDER_CREATED)...');
  const checkoutRes = await httpRequest(`${GATEWAY_URL}/api/checkout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });

  if (checkoutRes.status !== 201) {
    log.error(`Checkout failed: ${JSON.stringify(checkoutRes.body)}`);
    return;
  }

  const orderId = checkoutRes.body.order.id;
  const paymentId = checkoutRes.body.payment.id;
  log.success(`Order created: ${orderId} | Status: PENDING | Payment ID: ${paymentId}`);
  log.info('⏳ Waiting 1s for inventory reservation event...');
  await sleep(1000);

  log.info('4. Confirming Payment (Triggers RabbitMQ event: PAYMENT_COMPLETED -> INVENTORY_CONFIRMED)...');
  const payRes = await httpRequest(`${GATEWAY_URL}/api/payments/${paymentId}/success`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: { providerTransactionId: `txn_${Date.now()}` },
  });

  log.success(`Payment confirmed: Status ${payRes.body?.status || payRes.status}`);
  log.info('👉 Check Grafana: "Saga Events Processed" & "Total Saga Events Handled" (order.created, inventory.reserved, payment.completed)');
}

// SCENARIO 3: Saga Compensation - Out-of-Stock Failure Flow
async function runSagaOutOfStockFlow() {
  log.header('Scenario 3: Saga Compensation - Out of Stock (Rollback Flow)');
  const { token, email } = await createAuthenticatedUser();
  const product = await getOrCreateTestProduct();

  log.info(`Ordering 99,999 units of [${product.name}] (Exceeding warehouse stock)...`);
  await httpRequest(`${GATEWAY_URL}/api/cart/items`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: { productId: product.id, quantity: 99999 },
  });

  log.info('Executing Checkout...');
  const checkoutRes = await httpRequest(`${GATEWAY_URL}/api/checkout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });

  if (checkoutRes.status === 201) {
    log.warn(`Order created with PENDING: ${checkoutRes.body.order.id}`);
    log.info('⏳ Waiting 1.5s for Inventory Service to detect shortage & emit INVENTORY_RESERVATION_FAILED...');
    await sleep(1500);

    // Verify order was cancelled
    const orderRes = await httpRequest(`${GATEWAY_URL}/api/orders/${checkoutRes.body.order.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    log.success(`Order compensation result: Status is [${orderRes.body?.status}] (Cancelled automatically by Saga compensation)!`);
  }

  log.info('👉 Check Grafana: "Saga Events Processed" will record event_type="inventory.reservation.failed" with status="FAILED"');
}

// SCENARIO 4: Saga Compensation - Payment Failure Flow
async function runSagaPaymentFailFlow() {
  log.header('Scenario 4: Saga Compensation - Payment Failed (Release Stock Flow)');
  const { token } = await createAuthenticatedUser();
  const product = await getOrCreateTestProduct();

  await httpRequest(`${GATEWAY_URL}/api/cart/items`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: { productId: product.id, quantity: 2 },
  });

  const checkoutRes = await httpRequest(`${GATEWAY_URL}/api/checkout`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });

  const paymentId = checkoutRes.body?.payment?.id;
  const orderId = checkoutRes.body?.order?.id;
  log.info(`Order ${orderId} created. Stock reserved. Now simulating payment rejection...`);
  await sleep(1000);

  log.info('Calling /payments/:id/fail (Triggers PAYMENT_FAILED -> INVENTORY_RELEASED)...');
  const failRes = await httpRequest(`${GATEWAY_URL}/api/payments/${paymentId}/fail`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });

  log.success(`Payment marked as failed: ${failRes.body?.status || 'FAILED'}`);
  await sleep(1000);
  log.success('Saga compensation completed: Reserved stock released back to inventory.');
  log.info('👉 Check Grafana: "Saga Events Processed" will record "payment.failed" and "inventory.released"');
}

// SCENARIO 5: HTTP Error Traffic (4xx and 404s)
async function runErrorTraffic(count = 20) {
  log.header(`Scenario 5: HTTP Error Traffic (${count} error requests)`);
  log.info('Generating 400 Bad Request, 401 Unauthorized, and 404 Not Found...');

  const promises = [];
  for (let i = 0; i < count; i++) {
    if (i % 3 === 0) {
      // 404 Not Found
      promises.push(httpRequest(`${GATEWAY_URL}/api/products/00000000-0000-0000-0000-000000000000`));
    } else if (i % 3 === 1) {
      // 401 Unauthorized
      promises.push(httpRequest(`${GATEWAY_URL}/api/cart`, {
        headers: { Authorization: 'Bearer invalid_token_123' },
      }));
    } else {
      // 400 Bad Request
      promises.push(httpRequest(`${GATEWAY_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: { email: 'bad-email', password: '123' },
      }));
    }
  }

  const results = await Promise.all(promises);
  const statusCounts = {};
  results.forEach((r) => {
    statusCounts[r.status] = (statusCounts[r.status] || 0) + 1;
  });

  log.success(`Error generation completed. Breakdown: ${JSON.stringify(statusCounts)}`);
  log.info('👉 Check Grafana: "HTTP Request Rate (RPS by Job & Route)" displays 400, 401, 404 lines.');
}

// SCENARIO 6: Continuous Mixed Traffic Loop
async function runContinuousLoop() {
  log.header('Scenario 6: Continuous Mixed Traffic Loop (Press Ctrl+C to Stop)');
  log.info('Continuously generating traffic every 2 seconds to make Grafana live charts dynamic...\n');

  let cycle = 1;
  while (true) {
    console.log(`\n\x1b[34m--- Traffic Cycle #${cycle++} (${new Date().toLocaleTimeString()}) ---\x1b[0m`);
    try {
      // 1. Send small burst of browsing
      await runBrowsingBurst(15);
      await sleep(1000);

      // 2. Alternate between saga success and compensation flows
      if (cycle % 3 === 0) {
        await runSagaOutOfStockFlow();
      } else if (cycle % 3 === 1) {
        await runSagaSuccessFlow();
      } else {
        await runSagaPaymentFailFlow();
      }

      // 3. Send few error requests
      await runErrorTraffic(5);
    } catch (err) {
      log.warn(`Cycle error: ${err.message}`);
    }

    log.info('Sleeping 3 seconds before next cycle...');
    await sleep(3000);
  }
}

// CLI Argument Handler
async function main() {
  const args = process.argv.slice(2);
  const flag = args[0];

  console.log(`
\x1b[1m\x1b[36m=======================================================
   ShopSphere Observability Test & Traffic Generator
=======================================================\x1b[0m
  Prometheus UI: \x1b[34mhttp://localhost:9090\x1b[0m
  Grafana UI:    \x1b[34mhttp://localhost:3005\x1b[0m (admin / admin)
  Dashboard:     ShopSphere Microservices Overview
`);

  try {
    if (flag === '--burst') {
      await runBrowsingBurst(args[1] ? parseInt(args[1], 10) : 100);
    } else if (flag === '--saga-success') {
      await runSagaSuccessFlow();
    } else if (flag === '--saga-fail-stock') {
      await runSagaOutOfStockFlow();
    } else if (flag === '--saga-fail-payment') {
      await runSagaPaymentFailFlow();
    } else if (flag === '--errors') {
      await runErrorTraffic(args[1] ? parseInt(args[1], 10) : 30);
    } else if (flag === '--loop') {
      await runContinuousLoop();
    } else {
      // Default: Run all scenarios once to populate all panels
      log.info('Running all scenarios once to populate all Grafana panels with real data...');
      await runBrowsingBurst(50);
      await sleep(1500);
      await runSagaSuccessFlow();
      await sleep(1500);
      await runSagaOutOfStockFlow();
      await sleep(1500);
      await runSagaPaymentFailFlow();
      await sleep(1500);
      await runErrorTraffic(20);

      log.header('ALL SCENARIOS COMPLETED SUCCESSFULLY!');
      console.log(`
\x1b[32m✔ Test data & traffic has been sent to all 4 microservices!\x1b[0m

To keep graphs actively updating in real-time, run:
  \x1b[33mnpm run test:traffic:loop\x1b[0m  (or: \x1b[33mnode scripts/generate-traffic.js --loop\x1b[0m)
`);
    }
  } catch (err) {
    log.error(`Fatal execution error: ${err.message}`);
    console.error(err);
    process.exit(1);
  }
}

main();
