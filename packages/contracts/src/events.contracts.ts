import { randomUUID } from 'node:crypto';
import { ReservationStatus } from './inventory.contracts';

export interface BaseDomainEvent {
  eventId: string;
  eventVersion: number;
  occurredAt: string;
  producer: string;
  correlationId?: string;
  traceparent?: string;
  /** @deprecated Prefer occurredAt */
  timestamp?: string;
}

export function createDomainEvent<TPayload extends Record<string, unknown>>(
  producer: string,
  payload: TPayload,
  options?: {
    eventId?: string;
    eventVersion?: number;
    occurredAt?: string;
    correlationId?: string;
    traceparent?: string;
  },
): TPayload & BaseDomainEvent {
  const occurredAt = options?.occurredAt ?? new Date().toISOString();
  return {
    ...payload,
    eventId: options?.eventId ?? randomUUID(),
    eventVersion: options?.eventVersion ?? 1,
    occurredAt,
    timestamp: occurredAt,
    producer,
    ...(options?.correlationId ? { correlationId: options.correlationId } : {}),
    ...(options?.traceparent ? { traceparent: options.traceparent } : {}),
  };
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

export interface OrderExpiredEvent extends BaseDomainEvent {
  orderId: string;
  reason: string;
}

export interface InventoryReservedEvent extends BaseDomainEvent {
  reservationId: string;
  orderId: string;
  items: Array<{
    productId: string;
    quantity: number;
  }>;
  status: ReservationStatus.RESERVED;
  expiresAt?: string;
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
  status: ReservationStatus.CONFIRMED;
}

export interface InventoryReleasedEvent extends BaseDomainEvent {
  orderId: string;
  items?: Array<{
    productId: string;
    quantity: number;
  }>;
  reason: string;
  status: ReservationStatus.CANCELLED | ReservationStatus.EXPIRED;
}

export interface OrderCancelledEvent extends BaseDomainEvent {
  orderId: string;
  reason: string;
}

export enum EventPattern {
  ORDER_CREATED = 'order.created',
  ORDER_EXPIRED = 'order.expired',
  ORDER_CANCELLED = 'order.cancelled',
  INVENTORY_RESERVED = 'inventory.reserved',
  INVENTORY_RESERVATION_FAILED = 'inventory.reservation_failed',
  INVENTORY_CONFIRMED = 'inventory.confirmed',
  INVENTORY_RELEASED = 'inventory.released',
  PAYMENT_COMPLETED = 'payment.completed',
  PAYMENT_FAILED = 'payment.failed',
}
