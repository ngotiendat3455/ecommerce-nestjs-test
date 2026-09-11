import { Injectable, NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import { OrdersService } from '../orders/orders.service';
import { PaymentEntity } from './payment.entity';
import { PaymentRepository } from './payment.repository';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly paymentRepository: PaymentRepository,
    private readonly ordersService: OrdersService,
  ) {}

  async createPendingPayment(
    orderId: string,
    amount: string,
    manager?: EntityManager,
  ): Promise<PaymentEntity> {
    return this.paymentRepository.createPayment(
      orderId,
      amount,
      'PENDING',
      'INTERNAL',
      manager,
    );
  }

  async markSuccess(
    userId: string,
    paymentId: string,
    providerTransactionId?: string,
    manager?: EntityManager,
  ): Promise<PaymentEntity> {
    const existingPayment = await this.getOwnedPayment(
      userId,
      paymentId,
      manager,
    );
    const payment = await this.paymentRepository.updateStatus(
      paymentId,
      'SUCCESS',
      providerTransactionId,
      manager,
    );

    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    await this.ordersService.updateStatus(
      userId,
      existingPayment.order.id,
      'PAID',
      manager,
    );

    return payment;
  }

  async markFailed(
    userId: string,
    paymentId: string,
    manager?: EntityManager,
  ): Promise<PaymentEntity> {
    const existingPayment = await this.getOwnedPayment(
      userId,
      paymentId,
      manager,
    );
    const payment = await this.paymentRepository.updateStatus(
      paymentId,
      'FAILED',
      undefined,
      manager,
    );

    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    await this.ordersService.updateStatus(
      userId,
      existingPayment.order.id,
      'PAYMENT_FAILED',
      manager,
    );

    return payment;
  }

  private async getOwnedPayment(
    userId: string,
    paymentId: string,
    manager?: EntityManager,
  ): Promise<PaymentEntity> {
    const payment = await this.paymentRepository.findById(paymentId, manager);

    if (!payment || payment.order.user.id !== userId) {
      throw new NotFoundException('Payment not found');
    }

    return payment;
  }

  async getByOrderId(
    orderId: string,
    manager?: EntityManager,
  ): Promise<PaymentEntity | null> {
    return this.paymentRepository.findByOrderId(orderId, manager);
  }
}
