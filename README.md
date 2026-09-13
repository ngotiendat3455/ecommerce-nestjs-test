# ShopSphere

ShopSphere is a learning monorepo for a microservices-based commerce system.

The client-facing API is exposed through the API Gateway. Products and inventory
are owned by separate services and communicate with Core API over HTTP.

## Workspace layout

- `apps/core-api`: auth, carts, checkout, orders, and payments.
- `apps/catalog-service`: catalog API for products and catalog-owned data.
- `apps/inventory-service`: inventory ownership and stock reservations.
- `apps/api-gateway`: client-facing API gateway.
- `packages/contracts`: shared DTOs, interfaces, events, and request/response types.
- `packages/common`: shared constants, errors, guards, decorators, and utilities.

## Commands

```bash
npm install
npm run start:core
npm run start:catalog
npm run start:inventory
npm run start:gateway
npm run build
npm run lint
npm run test
```

The default development ports are:

| Service           | HTTP URL                | gRPC URL          |
| ----------------- | ----------------------- | ----------------- |
| API Gateway       | `http://localhost:4000` | -                 |
| Core API          | `http://localhost:3000` | - (gRPC Client)   |
| Catalog Service   | `http://localhost:3001` | `localhost:50051` |
| Inventory Service | `http://localhost:3002` | `localhost:50052` |

Use the gateway URL for client requests. Direct service URLs and gRPC ports are useful for
local service testing and high-performance inter-service communication.

Database migrations remain scoped to their owning application:

```bash
npm run migration:run:core
npm run migration:run:catalog
npm run migration:run:inventory
```

## API Workflow

The examples below use the gateway at `http://localhost:4000`. Run them in
order. Keep the returned token, product ID, order ID, and payment ID for the
next requests.

### 1. Register

```bash
curl -X POST http://localhost:4000/api/auth/register \
	-H 'Content-Type: application/json' \
	-d '{
		"name": "John Doe",
		"email": "john@example.com",
		"password": "password123"
	}'
```

Save `accessToken` from the response as `TOKEN`.

### 2. Login

```bash
curl -X POST http://localhost:4000/api/auth/login \
	-H 'Content-Type: application/json' \
	-d '{
		"email": "john@example.com",
		"password": "password123"
	}'
```

```bash
export TOKEN='<accessToken from register or login>'
```

### 3. List Products

```bash
curl http://localhost:4000/api/products
```

Product IDs are UUIDs. Save one returned `id` as `PRODUCT_ID`.

```bash
export PRODUCT_ID='<product UUID>'
```

### 4. Create a Product

```bash
curl -X POST http://localhost:4000/api/products \
	-H 'Content-Type: application/json' \
	-d '{
		"name": "AirPods Pro",
		"description": "Wireless noise-canceling earbuds",
		"price": 25000,
		"active": true
	}'
```

### 5. Update a Product

```bash
curl -X PATCH "http://localhost:4000/api/products/$PRODUCT_ID" \
	-H 'Content-Type: application/json' \
	-d '{
		"price": 24999
	}'
```

### 6. Add Inventory Stock

Inventory must exist before checkout can reserve stock. This is an internal
service endpoint for local development:

```bash
curl -X PUT "http://localhost:3002/inventory/$PRODUCT_ID" \
	-H 'Content-Type: application/json' \
	-d '{
		"availableQuantity": 20
	}'
```

### 7. Add an Item to the Cart

```bash
curl -X POST http://localhost:4000/api/cart/items \
	-H "Authorization: Bearer $TOKEN" \
	-H 'Content-Type: application/json' \
	-d "{
		\"productId\": \"$PRODUCT_ID\",
		\"quantity\": 2
	}"
```

### 8. Get the Cart

```bash
curl http://localhost:4000/api/cart \
	-H "Authorization: Bearer $TOKEN"
```

### 9. Checkout and Create an Order

```bash
curl -X POST http://localhost:4000/api/checkout \
	-H "Authorization: Bearer $TOKEN"
```

The response contains the created order and payment:

```json
{
  "order": {
    "id": "<order UUID>",
    "status": "PENDING"
  },
  "payment": {
    "id": "<payment UUID>",
    "status": "PENDING"
  },
  "reservation": {
    "status": "RESERVED"
  }
}
```

Save both IDs:

```bash
export ORDER_ID='<order UUID>'
export PAYMENT_ID='<payment UUID>'
```

### 10. List Orders

```bash
curl http://localhost:4000/api/orders \
	-H "Authorization: Bearer $TOKEN"
```

### 11. Get One Order

```bash
curl "http://localhost:4000/api/orders/$ORDER_ID" \
	-H "Authorization: Bearer $TOKEN"
```

### 12. Mark Payment Successful

```bash
curl -X POST "http://localhost:4000/api/payments/$PAYMENT_ID/success" \
	-H "Authorization: Bearer $TOKEN" \
	-H 'Content-Type: application/json' \
	-d '{
		"providerTransactionId": "test-payment-123"
	}'
```

This changes the payment to `SUCCESS` and the order to `PAID`.

### 13. Mark Payment Failed

```bash
curl -X POST "http://localhost:4000/api/payments/$PAYMENT_ID/fail" \
	-H "Authorization: Bearer $TOKEN"
```

This changes the payment to `FAILED` and the order to `PAYMENT_FAILED`.

## Gateway Endpoints

| Method   | Endpoint                           | Auth         |
| -------- | ---------------------------------- | ------------ |
| `GET`    | `/api/health`                      | No           |
| `POST`   | `/api/auth/register`               | No           |
| `POST`   | `/api/auth/login`                  | No           |
| `GET`    | `/api/products`                    | No           |
| `GET`    | `/api/products/:id`                | No           |
| `POST`   | `/api/products`                    | No           |
| `PATCH`  | `/api/products/:id`                | No           |
| `GET`    | `/api/cart`                        | Bearer token |
| `POST`   | `/api/cart/items`                  | Bearer token |
| `PATCH`  | `/api/cart/items/:productId`       | Bearer token |
| `DELETE` | `/api/cart/items/:productId`       | Bearer token |
| `POST`   | `/api/checkout`                    | Bearer token |
| `GET`    | `/api/orders`                      | Bearer token |
| `GET`    | `/api/orders/:id`                  | Bearer token |
| `POST`   | `/api/payments/:paymentId/success` | Bearer token |
| `POST`   | `/api/payments/:paymentId/fail`    | Bearer token |

## Notes

- Never commit `.env`, JWT secrets, database passwords, or real access tokens.
- Product and order IDs are UUIDs, not numeric IDs such as `1`.
- The checkout endpoint requires a non-empty cart and inventory stock for every
  product in the cart.
