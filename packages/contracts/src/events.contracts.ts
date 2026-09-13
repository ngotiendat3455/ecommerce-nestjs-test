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
