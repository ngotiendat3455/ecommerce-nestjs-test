export type OrderStatus =
  | 'PENDING'
  | 'PAID'
  | 'CANCELLED'
  | 'PAYMENT_FAILED';

export interface OrderItemResponse {
  id: string;
  productId: string;
  productName: string;
  unitPrice: string;
  quantity: number;
}

export interface OrderResponse {
  id: string;
  user?: {
    id: string;
    name?: string;
    email?: string;
  };
  userId?: string;
  status: OrderStatus | string;
  totalAmount: string;
  items?: OrderItemResponse[] | any[];
  createdAt?: string | Date;
}

export interface CreateOrderRequest {
  items: Array<{
    productId: string;
    productName: string;
    unitPrice: string;
    quantity: number;
  }>;
}
