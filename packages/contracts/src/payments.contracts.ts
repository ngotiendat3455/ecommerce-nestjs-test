export enum PaymentStatus {
  PENDING = 'PENDING',
  SUCCESS = 'SUCCESS',
  FAILED = 'FAILED',
  REFUNDED = 'REFUNDED',
}

export interface PaymentResponse {
  id: string;
  orderId: string;
  amount: string;
  status: PaymentStatus;
  provider: string;
  providerTransactionId?: string | null;
  createdAt: string;
}

export interface PaymentSuccessRequest {
  providerTransactionId: string;
}
