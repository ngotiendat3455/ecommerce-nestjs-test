import { OrderResponse } from './orders.contracts';
import { PaymentResponse } from './payments.contracts';
import { ReserveInventoryResponse } from './inventory.contracts';

export interface CheckoutResponse {
  order: OrderResponse;
  payment: PaymentResponse;
  reservation: ReserveInventoryResponse;
}
