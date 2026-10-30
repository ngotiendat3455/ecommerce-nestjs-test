# GIÁO ÁN MASTERCLASS: DESIGNING EVENT-DRIVEN MICROSERVICES VỚI KAFKA & REDPANDA
**Dựa trên tác phẩm kinh điển của Ben Stopford (O'Reilly / Confluent)**
**Giảng viên:** Senior Distributed Systems Architect

---

## 🧭 TỔNG QUAN KHÓA HỌC

* **Thời lượng:** 1 buổi chuyên sâu (4 giờ) hoặc 2 buổi (2 giờ/buổi).
* **Đối tượng:** Software Engineers, Backend Developers (NestJS / Java / Golang), Solution Architects.
* **Mục tiêu đầu ra:**
  1. Thấu hiểu triệt để sự khác biệt giữa **Request-Driven (RPC/REST)** và **Event-Driven (Log-centric)**.
  2. Nắm vững 4 trụ cột của Ben Stopford: **Log as Source of Truth**, **Turning the Database Inside Out**, **Single Writer Principle**, và **Lean Data**.
  3. Làm chủ **Saga Pattern (Choreography)** với cơ chế bù trừ giao dịch (Compensating Transactions).
  4. Tránh các bẫy chết người trên Production: **Dual-Write Problem**, **At-Least-Once Delivery**, và **Idempotent Consumers**.
  5. Trực tiếp thực hành trên kiến trúc tham chiếu **ShopSphere (Flash Sale Scenario)**.

---

## 📋 CẤU TRÚC 5 GIAI ĐOẠN SƯ PHẠM (THE 5-STAGE FRAMEWORK)

```
┌─────────────────┐     ┌───────────────────┐     ┌───────────────────────┐
│ GIAI ĐOẠN 1     │     │ GIAI ĐOẠN 2       │     │ GIAI ĐOẠN 3           │
│ The Hook & Pain ├────►│ Core Paradigm     ├────►│ Under The Hood        │
│ Sự sụp đổ REST  │     │ Event-driven Flash│     │ Compaction & RocksDB  │
└─────────────────┘     └───────────────────┘     └───────────┬───────────┘
                                                              │
                        ┌───────────────────┐     ┌───────────▼───────────┐
                        │ GIAI ĐOẠN 5       │     │ GIAI ĐOẠN 4           │
                        │ Chaos Lab & Live  │◄────┤ Production Pitfalls   │
                        │ Phá hủy hệ thống  │     │ Outbox & Idempotency  │
                        └───────────────────┘     └───────────────────────┘
```

---

### GIAI ĐOẠN 1: The Hook & The "Crash at 3 AM" (30 phút)

#### 1. Đặt vấn đề (Pain Point)
* **Kịch bản:** Đúng 00:00 ngày 11/11, chiến dịch Flash Sale mở bán tai nghe Sony với giá giảm 70%.
* Hệ thống Monolith hoặc Microservices gọi REST truyền thống:
  ```
  Client ──HTTP POST /orders──► OrderService ──HTTP POST /reserve──► InventoryService
                                      │
                                      └──HTTP POST /pay──────► PaymentGateway
                                      │
                                      └──HTTP POST /email────► EmailService
  ```
* **Thảm họa diễn ra:**
  * Cổng thanh toán phản hồi chậm ($3 - 5\text{s}$).
  * `OrderService` giữ kết nối HTTP treo chờ. Toàn bộ Connection Pool và Thread Pool bị cạn kiệt.
  * `EmailService` quá tải và trả về mã lỗi `503 Service Unavailable`.
  * Toàn bộ luồng tạo đơn thất bại. Khách hàng bấm F5 liên tục tạo nên đợt tấn công **Self-inflicted DDoS**.

#### 2. Phân tích nguyên nhân gốc rễ (Root Cause)
* **Temporal Coupling (Ràng buộc thời gian):** Người gửi và người nhận buộc phải cùng online và khỏe mạnh tại cùng một thời điểm.
* **Cascading Failures (Hiệu ứng sụp đổ dây chuyền):** Một service cấp thấp bị nghẽn làm tê liệt toàn bộ chuỗi dịch vụ phía trước.

---

### GIAI ĐOẠN 2: Core Paradigm — Chuyển dịch tư duy (45 phút)

#### 1. Sự kiện là một sự thật bất biến (Events are Facts)
* Trong REST: *"Làm ơn trừ kho cho tôi"* (Command - mệnh lệnh).
* Trong Event-Driven: *"Đơn hàng #DH-01 đã được tạo"* (Event - sự kiện quá khứ, không thể chối bỏ).

#### 2. Saga Pattern (Choreography) — Luồng Flash Sale thực tế
Dẫn dắt học viên qua cả hai kịch bản **Happy Path** và **Unhappy Path**:

```
[Khách bấm mua]
       │
       ▼
[Order Service] ──► (Topic: order.created)
                          │
         ┌────────────────┴────────────────┐
         ▼                                 ▼
[Inventory Service]                 [Analytics Service]
   (Giữ kho thành công)                (Ghi nhận số liệu)
         │
         ▼
(Topic: inventory.reserved)
         │
         ▼
[Payment Service] ──(Trừ thẻ lỗi)──► (Topic: payment.failed)
                                            │
         ┌──────────────────────────────────┴──────────────────────────────────┐
         ▼                                                                     ▼
[Inventory Service]                                                     [Order Service]
(Compensating Action: Nhả lại kho)                                     (Đổi trạng thái đơn: REJECTED)
   └──► (Topic: inventory.released)
```

* **Quy tắc Single Writer (Chương 11):**
  * Chỉ `InventoryService` mới được quyền cập nhật số lượng tồn kho và phát sự kiện `inventory.*`.
  * Không bao giờ cho phép `OrderService` ghi thẳng vào database của kho.

---

### GIAI ĐOẠN 3: "Turning the Database Inside Out" (45 phút)

#### 1. Tại sao không gọi HTTP lấy thông tin User?
* Khi cần gửi email xác nhận hoặc hiển thị giỏ hàng, cách cũ là gọi `GET /users/{id}`.
* Nếu $100.000$ đơn hàng/phút $\to$ `UserService` nhận $100.000$ request/phút $\to$ Database nghẽn cổ chai.

#### 2. KTable & Data Proximity (Đưa dữ liệu về cận kề CPU)
* **Log Compaction:** Topic `users` trong Kafka được cấu hình `cleanup.policy=compact`. Kafka sẽ chỉ lưu giữ giá trị mới nhất cho mỗi User ID.
* **Embedded State Store:** Thay vì gọi qua mạng, service nhúng một cơ sở dữ liệu siêu nhanh (**RocksDB**) ngay trong bộ nhớ/ổ cứng của tiến trình.
* Khi có đơn hàng, phép **Stream-Table JOIN** diễn ra trong nội bộ bộ nhớ với độ trễ $< 0.1\text{ms}$.

---

### GIAI ĐOẠN 4: Production Pitfalls & Giải pháp sống còn (50 phút)

#### 1. Cạm bẫy Dual-Write Problem
* Sai lầm kinh điển:
  ```typescript
  await this.orderRepo.save(order); // Bước 1: Ghi DB
  await this.kafkaProducer.send(event); // Bước 2: Bắn Event qua mạng
  ```
  *Nếu server bị crash hoặc mạng chập chờn giữa bước 1 và bước 2 $\to$ Đơn hàng có trong DB nhưng không ai xử lý!*
* **Giải pháp: Transactional Outbox Pattern**
  * Lưu sự kiện vào bảng `outbox_events` cùng Transaction ACID với đơn hàng.
  * Một background worker định kỳ đọc và publish lên Kafka/Redpanda với cơ chế Retry an toàn.

#### 2. Xử lý trùng lặp (Idempotent Consumer)
* Kafka cam kết gửi sự kiện **At-Least-Once** (Ít nhất một lần). Do mạng bị timeout khi ACK, Consumer có thể nhận 1 sự kiện 2 lần.
* Để không bị trừ kho 2 lần: Consumer sử dụng bảng `processed_events` để kiểm tra `eventId` trước khi thực thi logic nghiệp vụ.

---

### GIAI ĐOẠN 5: Hands-on Chaos Lab (50 phút)

* Học viên chạy kịch bản thực tế trên codebase `ShopSphere`:
  1. Khởi chạy cụm hạ tầng với Docker Compose (Redpanda + Postgres + Jaeger).
  2. Bơm 50 request mua cùng lúc cho sản phẩm chỉ còn tồn kho 5 chiếc.
  3. Cố tình tắt tiến trình `inventory-service` trong 10 giây, sau đó bật lại và quan sát hệ thống tự hồi phục.
  4. Mở Redpanda Console để theo dõi Topic Offset và Jaeger UI để theo dõi Distributed Trace.

---

## 🎯 BỘ CÂU HỎI VẤN ĐÁP SƯ PHẠM (GRILL-THE-STUDENT)

1. **Câu hỏi:** *"Nếu Kafka lưu toàn bộ lịch sử thì ổ cứng có bị đầy không?"*
   * **Đáp án:** Kafka có cơ chế **Retention Policy** (xóa theo thời gian/dung lượng) cho các topic dạng Event Stream, và **Log Compaction** (chỉ giữ bản ghi mới nhất theo key) cho các topic dạng Changelog/State.
2. **Câu hỏi:** *"Tại sao Kafka không dùng cơ chế Queue như RabbitMQ (tiêu thụ xong là xóa)?"*
   * **Đáp án:** Kafka là **Append-Only Commit Log**. Nhiều Consumer Group độc lập có thể đọc cùng một dữ liệu với tốc độ khác nhau, và có thể tua lại (Replay) dữ liệu quá khứ khi cần khắc phục sự cố.
3. **Câu hỏi:** *"Làm sao đảm bảo sự kiện đến đúng thứ tự thời gian?"*
   * **Đáp án:** Kafka bảo đảm thứ tự nghiêm ngặt trên **từng Partition**. Ta sử dụng `orderId` hoặc `productId` làm **Partition Key** để mọi sự kiện liên quan đến cùng một thực thể luôn rơi vào cùng một partition.
