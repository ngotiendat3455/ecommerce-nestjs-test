export interface BaseDomainEvent {
  eventId?: string;
  correlationId?: string;
  timestamp?: string;
}

export interface OrderCreatedEvent extends BaseDomainEvent {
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

export interface InventoryReservedEvent extends BaseDomainEvent {
  reservationId: string;
  orderId: string;
  items: Array<{
    productId: string;
    quantity: number;
  }>;
  status: 'RESERVED';
}

export interface InventoryReservationFailedEvent extends BaseDomainEvent {
  orderId: string;
  reason: string;
}

export interface PaymentCompletedEvent extends BaseDomainEvent {
  paymentId: string;
  orderId: string;
  amount: string;
  transactionId: string;
}

export interface PaymentFailedEvent extends BaseDomainEvent {
  paymentId: string;
  orderId: string;
  reason: string;
}

export interface InventoryConfirmedEvent extends BaseDomainEvent {
  orderId: string;
  reservationId?: string;
  status: 'CONFIRMED';
}

export interface InventoryReleasedEvent extends BaseDomainEvent {
  orderId: string;
  items?: Array<{
    productId: string;
    quantity: number;
  }>;
  reason: string;
  status: 'CANCELLED';
}

export interface OrderCancelledEvent extends BaseDomainEvent {
  orderId: string;
  reason: string;
}

export enum EventPattern {
  ORDER_CREATED = 'order.created',
  ORDER_CANCELLED = 'order.cancelled',
  INVENTORY_RESERVED = 'inventory.reserved',
  INVENTORY_RESERVATION_FAILED = 'inventory.reservation_failed',
  INVENTORY_CONFIRMED = 'inventory.confirmed',
  INVENTORY_RELEASED = 'inventory.released',
  PAYMENT_COMPLETED = 'payment.completed',
  PAYMENT_FAILED = 'payment.failed',
}
