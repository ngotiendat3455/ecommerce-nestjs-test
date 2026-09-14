const http = require('http');

function request(options, data) {
  return new Promise((resolve, reject) => {
    const req = http.request(options, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => {
        try {
          const parsed = body ? JSON.parse(body) : {};
          resolve({ status: res.statusCode, headers: res.headers, data: parsed });
        } catch (e) {
          resolve({ status: res.statusCode, headers: res.headers, data: body });
        }
      });
    });
    req.on('error', reject);
    if (data) {
      req.write(typeof data === 'string' ? data : JSON.stringify(data));
    }
    req.end();
  });
}

async function runDemo() {
  console.log('========================================================');
  console.log('🚀 DEMO DISTRIBUTED TRACING: core-api -> catalog-service');
  console.log('========================================================\n');

  // 1. Get available products from catalog-service (Port 3001)
  console.log('1️⃣ [Catalog Service] Lấy danh sách sản phẩm mẫu...');
  const catalogRes = await request({
    hostname: 'localhost',
    port: 3001,
    path: '/products',
    method: 'GET',
  });

  if (!Array.isArray(catalogRes.data) || catalogRes.data.length === 0) {
    throw new Error('Không tìm thấy sản phẩm nào trong catalog-service!');
  }
  const sampleProduct = catalogRes.data[0];
  console.log(`   -> Tìm thấy sản phẩm: "${sampleProduct.name}" (ID: ${sampleProduct.id}, Giá: $${sampleProduct.price})\n`);

  // 2. Register / Login user in core-api (Port 3000)
  const email = `tracer_${Date.now()}@example.com`;
  const password = 'Password@123';
  console.log(`2️⃣ [Core API] Đăng ký & đăng nhập tài khoản test: ${email}...`);

  const regRes = await request(
    {
      hostname: 'localhost',
      port: 3000,
      path: '/auth/register',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    },
    { email, password, name: 'Jaeger Tracing Tester' }
  );

  let token = regRes.data?.accessToken;
  if (!token) {
    // Try login if user already exists
    const loginRes = await request(
      {
        hostname: 'localhost',
        port: 3000,
        path: '/auth/login',
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      },
      { email, password }
    );
    token = loginRes.data?.accessToken;
  }

  if (!token) {
    throw new Error(`Đăng ký/đăng nhập thất bại: ${JSON.stringify(regRes.data)}`);
  }
  console.log('   -> Đăng nhập thành công! JWT Token nhận được.\n');

  // 3. Add Item to Cart (Trigger gRPC FindById)
  console.log('3️⃣ [Core API -> gRPC Catalog] Thêm sản phẩm vào giỏ hàng (Cart)...');
  console.log('   -> Core API sẽ gọi gRPC [CatalogService/FindById] sang catalog-service:50051');
  const cartRes = await request(
    {
      hostname: 'localhost',
      port: 3000,
      path: '/cart/items',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
    { productId: sampleProduct.id, quantity: 1 }
  );

  if (cartRes.status >= 400) {
    console.error('   Lỗi thêm giỏ hàng:', cartRes.data);
  } else {
    console.log('   -> Thêm giỏ hàng thành công!\n');
  }

  // 4. Checkout (Trigger gRPC FindByIds + RabbitMQ Event)
  console.log('4️⃣ [Core API -> gRPC Catalog + RabbitMQ] Thực hiện Checkout...');
  console.log('   -> Core API sẽ gọi gRPC [CatalogService/FindByIds] và emit Event [order.created]');
  const checkoutRes = await request(
    {
      hostname: 'localhost',
      port: 3000,
      path: '/checkout',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'idempotency-key': 'trace-checkout-' + Date.now(),
      },
    },
    {}
  );

  if (checkoutRes.status >= 400) {
    console.error('   Lỗi checkout:', checkoutRes.data);
  } else {
    console.log('   -> Checkout thành công! Mã đơn:', checkoutRes.data?.order?.id);
    console.log('   -> Tổng tiền:', checkoutRes.data?.order?.totalAmount);
  }

  console.log('\n========================================================');
  console.log('✅ HOÀN TẤT GỬI REQUEST TRACING!');
  console.log('🔍 BÂY GIỜ HÃY MỞ JAEGER UI ĐỂ XEM:');
  console.log('   Link: http://localhost:16686/search?service=core-api');
  console.log('========================================================');
}

runDemo().catch((err) => {
  console.error('\n❌ Có lỗi xảy ra:', err.message);
  console.log('\nLưu ý: Hãy đảm bảo cả 2 service đang chạy:');
  console.log(' - Terminal 1: npm run start:catalog');
  console.log(' - Terminal 2: npm run start:core');
});
