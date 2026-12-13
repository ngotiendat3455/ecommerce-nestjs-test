export enum OrderStatus {
  /** @deprecated Legacy initial status kept for backward compatibility during Phase 2 migration */
  PENDING = 'PENDING',
  PENDING_INVENTORY = 'PENDING_INVENTORY',
  AWAITING_PAYMENT = 'AWAITING_PAYMENT',
  PAID = 'PAID',
  CONFIRMED = 'CONFIRMED',
  PAYMENT_FAILED = 'PAYMENT_FAILED',
  EXPIRED = 'EXPIRED',
  CANCELLED = 'CANCELLED',
}

export interface OrderItemResponse {
  id: string;
  productId: string;
  productName: string;
  unitPrice: string;
  quantity: number;
}

export interface OrderResponse {
  id: string;
  userId: string;
  status: OrderStatus;
  totalAmount: string;
  items: OrderItemResponse[];
  expiresAt?: string | null;
  createdAt: string;
}

export interface CreateOrderRequest {
  items: Array<{
    productId: string;
    productName: string;
    unitPrice: string;
    quantity: number;
  }>;
}
