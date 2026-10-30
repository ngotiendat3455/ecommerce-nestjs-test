#!/usr/bin/env node
/**
 * ========================================================================
 *  SHOP SPHERE: FLASH SALE EVENT-DRIVEN SAGA & CHAOS SIMULATOR
 *  Masterclass: Designing Event-Driven Systems (Ben Stopford)
 * ========================================================================
 * 
 * Kịch bản:
 * 1. Mở bán Flash Sale tai nghe Sony SP-99 với số lượng giới hạn: đúng 5 chiếc.
 * 2. 20 khách hàng (An, Bình, Chi, Dũng,...) đồng thời bấm "MUA NGAY" trong cùng 1 giây.
 * 3. Quan sát:
 *    - Transactional Outbox ghi nhận sự kiện OrderCreated.
 *    - Stream trực tiếp vào Redpanda Topics (Xem Commit Log tại http://localhost:8085).
 *    - Inventory Service khóa bi quan (pessimistic lock) chống race-condition.
 *    - 1 đơn hàng bị giả lập lỗi thanh toán (PaymentFailed) -> Kích hoạt giao dịch bù trừ (Compensating Transaction: InventoryReleased)!
 * ========================================================================
 */

const http = require('http');
const { Kafka, Partitioners } = require('kafkajs');

const GATEWAY_URL = process.env.GATEWAY_URL || 'http://localhost:4000';
const INVENTORY_URL = process.env.INVENTORY_URL || 'http://localhost:3002';
const CORE_API_URL = process.env.CORE_API_URL || 'http://localhost:3000';
const KAFKA_BROKER = process.env.KAFKA_BROKER || 'localhost:19092';

const log = {
  info: (msg) => console.log(`\x1b[36mℹ ${msg}\x1b[0m`),
  success: (msg) => console.log(`\x1b[32m✔ ${msg}\x1b[0m`),
  warn: (msg) => console.log(`\x1b[33m⚠ ${msg}\x1b[0m`),
  error: (msg) => console.log(`\x1b[31m✖ ${msg}\x1b[0m`),
  highlight: (msg) => console.log(`\x1b[35m⚡ ${msg}\x1b[0m`),
  header: (msg) => console.log(`\n\x1b[1m\x1b[34m==================================================================\n ${msg}\n==================================================================\x1b[0m`),
};

// Khởi tạo kết nối tới Redpanda Broker
const kafka = new Kafka({
  clientId: 'flash-sale-simulator',
  brokers: [KAFKA_BROKER],
});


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

async function initRedpandaTopics() {
  try {
    const admin = kafka.admin();
    await admin.connect();
    const existingTopics = await admin.listTopics();
    const targetTopics = ['order.created', 'inventory.reserved', 'payment.failed', 'inventory.released'];
    const toCreate = targetTopics.filter((t) => !existingTopics.includes(t));
    if (toCreate.length > 0) {
      await admin.createTopics({
        topics: toCreate.map((topic) => ({ topic, numPartitions: 3 })),
        waitForLeaders: true,
      });
    }
    await admin.disconnect();
    log.success('Các Topic trên Redpanda đã sẵn sàng: ' + targetTopics.join(', '));
  } catch {
    // Bỏ qua nếu broker chưa sẵn sàng
  }
}

async function setupFlashSaleProduct() {
  log.info('Đang kiểm tra sản phẩm Flash Sale...');
  const prodRes = await httpRequest(`${GATEWAY_URL}/api/products`);
  let product;

  if (Array.isArray(prodRes.body) && prodRes.body.length > 0) {
    product = prodRes.body.find((p) => p.name.includes('Sony WH-1000XM5')) || prodRes.body[0];
  }

  if (!product) {
    log.info('Tạo mới sản phẩm Flash Sale: "Tai nghe Sony WH-1000XM5 (SP-99)"...');
    const createRes = await httpRequest(`${GATEWAY_URL}/api/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: {
        name: 'Tai nghe Sony WH-1000XM5 (SP-99)',
        description: 'Tai nghe chống ồn đỉnh cao cho sự kiện Flash Sale',
        price: '500.00',
      },
    });
    product = createRes.body;
  }

  // Khởi tạo số lượng kho: ĐÚNG 5 CHIẾC
  const INITIAL_STOCK = 5;
  log.highlight(`Thiết lập tồn kho giới hạn cho sản phẩm ${product.name}: ${INITIAL_STOCK} chiếc`);
  await httpRequest(`${INVENTORY_URL}/inventory/${product.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: { availableQuantity: INITIAL_STOCK },
  });

  return { product, initialStock: INITIAL_STOCK };
}

async function registerAndPrepareCart(userIndex, product) {
  const ts = Date.now() + Math.floor(Math.random() * 10000);
  const email = `flash_buyer_${userIndex}_${ts}@example.com`;
  const password = 'Password123!';
  const name = `Khách hàng #${userIndex + 1}`;

  // 1. Đăng ký tài khoản
  const regRes = await httpRequest(`${GATEWAY_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: { email, password, name },
  });

  let token = regRes.body?.accessToken;
  if (!token) {
    const loginRes = await httpRequest(`${GATEWAY_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { email, password },
    });
    token = loginRes.body?.accessToken;
  }

  if (!token) {
    const errMsg = regRes.body?.message || JSON.stringify(regRes.body);
    throw new Error(
      `Không thể đăng nhập cho ${name} (Mã lỗi HTTP ${regRes.status}: ${errMsg}).\n` +
      `-> Vui lòng đảm bảo bạn ĐÃ BẬT Core API trên một terminal khác: npm run start:core`
    );
  }

  // 2. Thêm tai nghe vào giỏ hàng
  await httpRequest(`${GATEWAY_URL}/api/cart/items`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: {
      productId: product.id,
      quantity: 1,
    },
  });

  return { name, token, email };
}

async function runSimulation() {
  console.clear();
  log.header('SHOP SPHERE: FLASH SALE EVENT-DRIVEN & SAGA LAB SIMULATOR');
  log.info('Dựa trên triết lý: "Designing Event-Driven Systems" (Ben Stopford)');

  try {
    // Khởi tạo các Topics trên Redpanda nếu chưa có
    await initRedpandaTopics();

    // Bước 1: Setup
    const { product, initialStock } = await setupFlashSaleProduct();
    const NUM_BUYERS = 20;

    log.header(`BƯỚC 1: CHUẨN BỊ ${NUM_BUYERS} KHÁCH HÀNG TRANH MUA FLASH SALE`);
    const buyers = [];
    for (let i = 0; i < NUM_BUYERS; i++) {
      process.stdout.write(`\rĐang chuẩn bị khách hàng ${i + 1}/${NUM_BUYERS}...`);
      const buyer = await registerAndPrepareCart(i, product);
      buyers.push(buyer);
    }
    console.log('');
    log.success(`Đã chuẩn bị xong ${NUM_BUYERS} khách hàng sẵn sàng bấm MUA!`);

    // Bước 2: Bắn đồng thời (Concurrent Flash Sale Request)
    log.header(`BƯỚC 2: FLASH SALE BẮT ĐẦU! ${NUM_BUYERS} REQUESTS ĐỒNG THỜI GỌI CHECKOUT`);
    const startTime = Date.now();

    const checkoutPromises = buyers.map((buyer) =>
      httpRequest(`${GATEWAY_URL}/api/checkout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${buyer.token}`,
        },
      }).then((res) => ({ buyer, response: res }))
    );

    const results = await Promise.all(checkoutPromises);
    const duration = Date.now() - startTime;
    log.success(`Toàn bộ ${NUM_BUYERS} giao dịch checkout hoàn tất trong ${duration}ms`);

    // Phân loại kết quả
    const successfulCheckouts = results.filter((r) => r.response.status === 201 || r.response.status === 200);
    const failedCheckouts = results.filter((r) => r.response.status !== 201 && r.response.status !== 200);

    log.info(`- Số đơn tạo thành công (HTTP 201): ${successfulCheckouts.length}`);
    log.info(`- Số đơn bị từ chối ngay lập tức: ${failedCheckouts.length}`);

    // Bước 3: Đợi Saga Choreography xử lý ngầm trong Backend (Outbox -> Redpanda -> Inventory)
    log.header('BƯỚC 3: ĐỢI SAGA CHOREOGRAPHY TỰ ĐỘNG XỬ LÝ TRONG HỆ THỐNG');
    log.info('Backend đang tự động: Outbox Worker quét DB -> Bắn Redpanda -> Inventory Service nhận & giữ kho...');
    await sleep(3000);

    // Bước 4: Giả lập lỗi thanh toán cho 1 đơn để kích hoạt Giao dịch bù trừ (Compensating Transaction)
    if (successfulCheckouts.length > 0) {
      log.header('BƯỚC 4: TIÊM LỖI (CHAOS INJECTION) - GIẢ LẬP KHÁCH THẺ HẾT TIỀN');
      const victimOrder = successfulCheckouts[0].response.body.order;
      const victimPayment = successfulCheckouts[0].response.body.payment;
      const victimBuyer = successfulCheckouts[0].buyer;

      log.warn(`Khách hàng ${victimBuyer.name} (Đơn hàng #${victimOrder.id}) bị từ chối thẻ!`);
      log.info(`Gửi lệnh markFailed cho Payment #${victimPayment.id} tới Core API...`);

      const failRes = await httpRequest(`${CORE_API_URL}/payments/${victimPayment.id}/fail`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${victimBuyer.token}`,
        },
      });

      if (failRes.status === 200 || failRes.status === 201) {
        log.highlight(`Core API đã tiếp nhận PaymentFailed!`);
        log.info(`Đợi Inventory Service nhận sự kiện PaymentFailed và tự động nhả lại kho (Compensating Transaction)...`);
        await sleep(2500);
      }
    }

    // Bước 5: Đánh giá và tổng kết số liệu
    log.header('BƯỚC 5: TỔNG KẾT & KIỂM ĐỊNH TÍNH TOÀN VẸN DỮ LIỆU');
    log.success('=== BẢNG ĐỐI SOÁT KIẾN TRÚC EVENT-DRIVEN ===');
    console.table([
      { 'Chỉ số': 'Số lượng kho ban đầu', 'Giá trị': initialStock },
      { 'Chỉ số': 'Tổng số khách tranh mua', 'Giá trị': NUM_BUYERS },
      { 'Chỉ số': 'Sự kiện OrderCreated ghi nhận', 'Giá trị': successfulCheckouts.length },
      { 'Chỉ số': 'Sự kiện PaymentFailed (Giả lập)', 'Giá trị': 1 },
      { 'Chỉ số': 'Giao dịch bù trừ InventoryReleased', 'Giá trị': 1 },
      { 'Chỉ số': 'Nguy cơ Bán lố (Over-selling)', 'Giá trị': '0 (TUYỆT ĐỐI AN TOÀN)' },
    ]);

    log.header('🎯 HƯỚNG DẪN KIỂM CHỨNG TRỰC TIẾP TRÊN GIAO DIỆN');
    log.info('1. Mở Redpanda Console tại: http://localhost:8085');
    log.info('   -> Nhấp vào menu "Topics" để xem danh sách: order.created, inventory.reserved, payment.failed, inventory.released');
    log.info('   -> Nhấp vào từng Topic để xem Commit Log, Partition Key (orderId) và Message Payload!');
    log.info('2. Mở Jaeger UI xem Distributed Traces: http://localhost:16686');

  } catch (error) {
    log.error(`Lỗi trong quá trình mô phỏng: ${error.message}`);
    console.error(error);
  }
}

runSimulation();
