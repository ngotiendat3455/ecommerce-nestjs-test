export interface OrderCreatedEvent {
  orderId: string;
  userId: string;
  totalAmount: string;
  items: Array<{
    productId: string;
    productName: string;
    unitPrice: string;
    quantity: number;
  }>;
  createdAt: string;
}

export interface InventoryReservedEvent {
  reservationId: string;
  orderId: string;
  items: Array<{
    productId: string;
    quantity: number;
  }>;
  status: 'RESERVED';
}

export interface InventoryReservationFailedEvent {
  orderId: string;
  reason: string;
}

export interface PaymentCompletedEvent {
  paymentId: string;
  orderId: string;
  amount: string;
  transactionId: string;
}

export interface PaymentFailedEvent {
  paymentId: string;
  orderId: string;
  reason: string;
}

export interface InventoryConfirmedEvent {
  orderId: string;
  reservationId?: string;
  status: 'CONFIRMED';
}

export interface InventoryReleasedEvent {
  orderId: string;
  items?: Array<{
    productId: string;
    quantity: number;
  }>;
  reason: string;
  status: 'CANCELLED';
}

export enum EventPattern {
  ORDER_CREATED = 'order.created',
  INVENTORY_RESERVED = 'inventory.reserved',
  INVENTORY_RESERVATION_FAILED = 'inventory.reservation_failed',
  INVENTORY_CONFIRMED = 'inventory.confirmed',
  INVENTORY_RELEASED = 'inventory.released',
  PAYMENT_COMPLETED = 'payment.completed',
  PAYMENT_FAILED = 'payment.failed',
}
