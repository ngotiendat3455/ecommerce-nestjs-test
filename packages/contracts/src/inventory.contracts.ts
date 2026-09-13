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
  status: 'RESERVED' | 'CANCELLED';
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
