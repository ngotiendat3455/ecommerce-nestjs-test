export type PaymentStatus = 'PENDING' | 'SUCCESS' | 'FAILED';

export interface PaymentResponse {
  id: string;
  order?: { id: string };
  orderId?: string;
  amount: string;
  status: PaymentStatus | string;
  provider: string;
  providerTransactionId?: string | null;
  createdAt?: string | Date;
}

export interface PaymentSuccessRequest {
  providerTransactionId: string;
}
