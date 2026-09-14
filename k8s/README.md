# Hướng dẫn Vận hành Kubernetes (K8s) cho ShopSphere Microservices

Kiến trúc triển khai trên Kubernetes được thiết kế theo chuẩn **Cloud Native Computing Foundation (CNCF)**, giúp kiểm soát chặt chẽ tài nguyên hệ thống và giám sát toàn diện.

---

## 1. Cấu trúc Thư mục K8s

```
k8s/
├── 00-namespace.yaml          # Namespace biệt lập: "shopsphere"
├── 01-configmap-secrets.yaml  # Cấu hình tập trung (Env) & Bảo mật (Secrets)
├── 02-infrastructure/         # Hạ tầng dùng chung (Data + Observability)
│   ├── postgres.yaml          # Cơ sở dữ liệu quan hệ PostgreSQL
│   ├── rabbitmq.yaml          # Message Broker (AMQP 5672 & Management 15672)
│   ├── redis.yaml             # In-Memory Cache (Port 6379)
│   ├── jaeger.yaml            # Tracing Collector & UI (16686, 4317, 4318)
│   ├── prometheus.yaml        # Metrics Scraper & TSDB (Port 9090)
│   ├── alertmanager.yaml      # Cảnh báo & định tuyến sự cố Alertmanager (Port 9093)
│   └── grafana.yaml           # Trực quan hóa Dashboard (Port 3000)
├── 03-services/               # 4 Microservices chính (Requests/Limits, Probes)
│   ├── catalog-service.yaml   # Catalog & Product Service (HTTP 3001, gRPC 50051)
│   ├── inventory-service.yaml # Kho hàng & Saga Worker (HTTP 3002, gRPC 50052)
│   ├── core-api.yaml          # Order, Auth, Cart, Checkout Orchestrator (HTTP 3000)
│   └── api-gateway.yaml       # API Gateway & Circuit Breaker (HTTP 4000)
├── 04-hpa.yaml                # Tự động co giãn Pod (Horizontal Pod Autoscaler)
└── 05-ingress.yaml            # NGINX Ingress Controller định tuyến Domain ngoài
```

---

## 2. Kiểm soát Tài nguyên (Resource Requests & Limits)

Mỗi Pod được cấu hình tường minh để tránh hiện tượng **"Noisy Neighbor"** (một dịch vụ ngốn hết RAM làm sập các dịch vụ khác):

| Service | CPU Request | CPU Limit | RAM Request | RAM Limit | Cơ chế bảo vệ |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **api-gateway** | `100m` (0.1 CPU) | `500m` (0.5 CPU) | `128Mi` | `256Mi` | Circuit Breaker, Probes |
| **core-api** | `150m` (0.15 CPU) | `500m` (0.5 CPU) | `192Mi` | `384Mi` | HPA (75%), Readiness Probe |
| **catalog-service** | `100m` (0.1 CPU) | `500m` (0.5 CPU) | `128Mi` | `256Mi` | Redis Cache (giảm tải DB) |
| **inventory-service** | `100m` (0.1 CPU) | `500m` (0.5 CPU) | `128Mi` | `256Mi` | Event-driven AMQP worker |
| **PostgreSQL** | `150m` | `500m` | `256Mi` | `512Mi` | Persistent memory |
| **Redis** | `50m` | `250m` | `64Mi` | `256Mi` | Low latency in-memory |
| **RabbitMQ** | `100m` | `500m` | `256Mi` | `512Mi` | AMQP queuing |
| **Prometheus** | `100m` | `500m` | `256Mi` | `512Mi` | Time-series metrics DB |
| **Alertmanager** | `50m` | `200m` | `64Mi` | `128Mi` | Alert routing & deduplication |
| **Jaeger** | `100m` | `500m` | `256Mi` | `512Mi` | Distributed Trace storage |

---

## 3. Quy trình Triển khai (Deployment Steps)

### Bước 1: Build Docker Images
Từ thư mục gốc dự án:
```powershell
# Build API Gateway
docker build --build-arg SERVICE=api-gateway -t shopsphere/api-gateway:latest .

# Build Core API
docker build --build-arg SERVICE=core-api -t shopsphere/core-api:latest .

# Build Catalog Service
docker build --build-arg SERVICE=catalog-service -t shopsphere/catalog-service:latest .

# Build Inventory Service
docker build --build-arg SERVICE=inventory-service -t shopsphere/inventory-service:latest .
```

### Bước 2: Apply Manifests vào K8s Cluster
Chạy lệnh PowerShell hoặc Bash:
```powershell
# 1. Tạo Namespace
kubectl apply -f k8s/00-namespace.yaml

# 2. Áp dụng ConfigMap và Secret
kubectl apply -f k8s/01-configmap-secrets.yaml

# 3. Khởi động Hạ tầng (DB, Redis, RabbitMQ, Jaeger, Prometheus, Grafana)
kubectl apply -f k8s/02-infrastructure/

# 4. Khởi động 4 Microservices
kubectl apply -f k8s/03-services/

# 5. Kích hoạt HPA & Ingress
kubectl apply -f k8s/04-hpa.yaml
kubectl apply -f k8s/05-ingress.yaml
```

### Bước 3: Kiểm tra Trạng thái Pods
```powershell
kubectl get pods -n shopsphere
kubectl get svc -n shopsphere
kubectl get hpa -n shopsphere
```

---

## 4. Truy cập Dịch vụ từ Máy Host (Port-forwarding)

Để trải nghiệm và debug trực tiếp trên máy cục bộ:

```powershell
# 1. API Gateway (Endpoint chính cho người dùng & Swagger)
kubectl port-forward -n shopsphere svc/api-gateway 4000:4000

# 2. Grafana Dashboards (user: admin / pass: admin)
kubectl port-forward -n shopsphere svc/shopsphere-grafana 3005:3000

# 3. Jaeger Tracing Web UI
kubectl port-forward -n shopsphere svc/shopsphere-jaeger 16686:16686

# 4. Prometheus UI & Scrape Targets
kubectl port-forward -n shopsphere svc/shopsphere-prometheus 9090:9090

# 5. Alertmanager Web UI (Quản lý cảnh báo)
kubectl port-forward -n shopsphere svc/shopsphere-alertmanager 9093:9093

# 6. RabbitMQ Management Dashboard (guest / guest)
kubectl port-forward -n shopsphere svc/shopsphere-rabbitmq 15672:15672
```

---

## 5. Hệ thống Cảnh báo Thông minh (Alertmanager & Alert Rules)

Prometheus được tích hợp sẵn 6 quy tắc cảnh báo (Alert Rules) chuẩn production, tự động chuyển tiếp tới Alertmanager:

1. **`ServiceDown` (Critical)**: Kích hoạt khi có microservice bị sập (`up == 0`) trong hơn 30 giây.
2. **`HighHttpErrorRate5xx` (Critical)**: Kích hoạt khi tỉ lệ lỗi HTTP 5xx vượt quá 5% tổng request trong 1 phút.
3. **`HighHttpLatencyP95` (Warning)**: Kích hoạt khi thời gian phản hồi P95 vượt ngưỡng 1.5 giây trong 1 phút.
4. **`SagaFailureSpike` (Warning)**: Kích hoạt khi có lỗi giao dịch phân tán tăng đột biến (Saga Rollback liên tục).
5. **`NodeJsEventLoopLagHigh` (Warning)**: Kích hoạt khi Node.js Event Loop bị block/lag trên 200ms.
6. **`NodeJsHighMemoryUsage` (Warning)**: Kích hoạt khi dung lượng bộ nhớ Heap vượt 90% trần an toàn.

