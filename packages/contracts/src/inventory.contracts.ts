export enum ReservationStatus {
  PENDING = 'PENDING',
  RESERVED = 'RESERVED',
  CONFIRMED = 'CONFIRMED',
  CANCELLED = 'CANCELLED',
  EXPIRED = 'EXPIRED',
}

export interface ReservationItem {
  productId: string;
  quantity: number;
}

export interface ReserveInventoryRequest {
  idempotencyKey: string;
  items: ReservationItem[];
}

export interface ReserveInventoryResponse {
  id: string;
  idempotencyKey: string;
  items: ReservationItem[];
  status: ReservationStatus;
  expiresAt?: string | null;
  createdAt?: string;
}

export interface SetStockRequest {
  availableQuantity: number;
}

export interface InventoryResponse {
  productId: string;
  availableQuantity: number;
  reservedQuantity: number;
  updatedAt?: string;
}
