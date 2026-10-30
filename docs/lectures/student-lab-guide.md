# HƯỚNG DẪN THỰC HÀNH LAB CHO HỌC VIÊN (STUDENT WORKBOOK)
**Chủ đề: Xây dựng Hệ thống Flash Sale Kháng lỗi với Kafka / Redpanda & NestJS**

---

## 🚀 MỤC TIÊU BÀI LAB

1. Triển khai cụm hạ tầng Microservices kèm Redpanda Event Broker và Redpanda Console.
2. Nắm bắt cơ chế **Transactional Outbox Pattern** để triệt tiêu lỗi Dual-Write trong thương mại điện tử.
3. Chạy luồng **Saga Choreography** với giao dịch bù trừ (Compensating Transaction) khi xảy ra lỗi thanh toán.
4. Bơm tải mô phỏng Flash Sale (100 concurrent requests) và tiêm lỗi (Chaos Engineering).

---

## 🛠️ PHẦN 1: CHUẨN BỊ MÔI TRƯỜNG

### 1. Khởi động Hạ tầng Docker Compose
```bash
docker-compose up -d
```

Các dịch vụ sẽ sẵn sàng tại các cổng:
* **Redpanda Broker (Kafka API):** `localhost:9092`
* **Redpanda Console UI:** `http://localhost:8085` (Giao diện trực quan xem Topics, Partitions, Messages)
* **PostgreSQL:** `localhost:5432`
* **Jaeger Tracing:** `http://localhost:16686`

### 2. Khởi chạy các Microservices
Mở 3 terminal riêng biệt:
```bash
# Terminal 1: Core API (Orders, Checkout, Payments, Outbox Publisher)
npm run start:core

# Terminal 2: Inventory Service (Kho hàng, Idempotent Consumer, Saga Rollback)
npm run start:inventory

# Terminal 3: API Gateway
npm run start:gateway
```

---

## 🧪 PHẦN 2: CÁC BÀI THỰC HÀNH CHI TIẾT

### Lab 1: Giải phẫu Lỗi Dual-Write & Triển khai Transactional Outbox
* **Mục tiêu:** Hiểu tại sao việc ghi vào DB rồi mới `emit` event qua mạng là lỗ hổng chí mạng.
* **Nhiệm vụ:**
  1. Mở file [checkout.service.ts](file:///d:/learn/micro-nestjs/nestjs-ecommerce-microservices/apps/core-api/src/modules/checkout/checkout.service.ts).
  2. Quan sát cách `OrderCreatedEvent` được ghi trực tiếp vào bảng `outbox_events` cùng transaction ACID với bảng `orders`.
  3. Mở file [outbox-publisher.service.ts](file:///d:/learn/micro-nestjs/nestjs-ecommerce-microservices/apps/core-api/src/modules/orders/outbox-publisher.service.ts) để xem cơ chế Polling Publisher quét các bản ghi `PENDING` đẩy lên Redpanda/Kafka.

### Lab 2: Saga Choreography & Compensating Transaction (Flash Sale)
* **Kịch bản kiểm thử:**
  1. Sản phẩm: Tai nghe Sony `SP-99` (Kho còn lại: **5 chiếc**).
  2. Đơn hàng #1: Khách hàng An đặt mua 1 chiếc $\to$ Kho giữ thành công (`InventoryReserved`) $\to$ Thanh toán thành công $\to$ Đơn hoàn tất.
  3. Đơn hàng #2: Khách hàng Bình đặt mua 1 chiếc $\to$ Kho giữ thành công $\to$ Thanh toán bị thẻ từ chối (`PaymentFailed`) $\to$ Kích hoạt bù trừ: Kho tự động nhả lại 1 chiếc (`InventoryReleased`)!

### Lab 3: Chaos Engineering & Idempotency Testing
* **Nhiệm vụ:**
  1. Chạy script mô phỏng Flash Sale:
     ```bash
     node scripts/simulate-flash-sale.js
     ```
  2. Trong lúc script đang chạy, mở một terminal khác và cố tình kill tiến trình `inventory-service` trong 5 giây rồi bật lại.
  3. **Kết quả kỳ vọng:**
     - Không có đơn hàng nào bị kẹt trạng thái không rõ ràng.
     - Sau khi `inventory-service` sống lại, nó tiêu thụ hết message từ Kafka offset cũ.
     - Số lượng tồn kho cuối cùng phải khớp tuyệt đối (không bị âm kho, không bị mất hàng).

### Lab 4: Observability với Redpanda Console & Jaeger Tracing
1. Mở trình duyệt tại `http://localhost:8085`:
   - Kiểm tra topic `order.events` và `inventory.events`.
   - Xem cấu trúc từng bản ghi: `key = orderId`, `headers`, `payload`.
2. Mở Jaeger UI tại `http://localhost:16686`:
   - Tìm kiếm trace của `POST /checkout`.
   - Quan sát cây Span phân tán từ API Gateway $\to$ Core API $\to$ Outbox $\to$ Kafka Broker $\to$ Inventory Service.
