import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { EntityManager } from 'typeorm';
import {
  EventPattern,
  PaymentCompletedEvent,
  PaymentFailedEvent,
} from '@shopsphere/contracts';

import { OrdersService } from '../orders/orders.service';
import { PaymentEntity } from './payment.entity';
import { PaymentRepository } from './payment.repository';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly paymentRepository: PaymentRepository,
    private readonly ordersService: OrdersService,
    @Inject('INVENTORY_SERVICE')
    private readonly inventoryClient: ClientProxy,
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

    this.logger.log(
      `[RabbitMQ] Emitting ${EventPattern.PAYMENT_COMPLETED} for order ${existingPayment.order.id}`,
    );

    this.inventoryClient.emit<any, PaymentCompletedEvent>(
      EventPattern.PAYMENT_COMPLETED,
      {
        paymentId: payment.id,
        orderId: existingPayment.order.id,
        amount: payment.amount,
        transactionId: providerTransactionId ?? 'manual-success',
      },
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

    this.logger.log(
      `[RabbitMQ] Emitting ${EventPattern.PAYMENT_FAILED} for order ${existingPayment.order.id}`,
    );

    this.inventoryClient.emit<any, PaymentFailedEvent>(
      EventPattern.PAYMENT_FAILED,
      {
        paymentId: payment.id,
        orderId: existingPayment.order.id,
        reason: 'Payment failed or cancelled',
      },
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
