import {
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { EntityManager } from 'typeorm';
import {
  createDomainEvent,
  EventPattern,
  PaymentCompletedEvent,
  PaymentFailedEvent,
} from '@shopsphere/contracts';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OrdersService } from '../orders/orders.service';
import { OutboxEntity, OutboxStatus } from '../orders/outbox.entity';
import { OutboxPublisherService } from '../orders/outbox-publisher.service';
import { PaymentEntity } from './payment.entity';
import { PaymentRepository } from './payment.repository';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly paymentRepository: PaymentRepository,
    private readonly ordersService: OrdersService,
    private readonly outboxPublisher: OutboxPublisherService,
    @InjectRepository(OutboxEntity)
    private readonly outboxRepository: Repository<OutboxEntity>,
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
      `[Outbox] Storing ${EventPattern.PAYMENT_COMPLETED} in Outbox for order ${existingPayment.order.id}`,
    );

    const paymentCompletedPayload: PaymentCompletedEvent = createDomainEvent(
      'core-api',
      {
        paymentId: payment.id,
        orderId: existingPayment.order.id,
        amount: payment.amount,
        transactionId: providerTransactionId ?? 'manual-success',
      },
      { correlationId: existingPayment.order.id },
    );

    const outboxRecord = this.outboxRepository.create({
      aggregateType: 'PAYMENT',
      aggregateId: existingPayment.order.id,
      eventType: EventPattern.PAYMENT_COMPLETED,
      payload: paymentCompletedPayload,
      status: OutboxStatus.PENDING,
    });
    await this.outboxRepository.save(outboxRecord);

    setTimeout(() => {
      this.outboxPublisher.publishPendingEvents().catch(() => {});
    }, 0);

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
      `[Outbox] Storing ${EventPattern.PAYMENT_FAILED} in Outbox for order ${existingPayment.order.id}`,
    );

    const paymentFailedPayload: PaymentFailedEvent = createDomainEvent(
      'core-api',
      {
        paymentId: payment.id,
        orderId: existingPayment.order.id,
        reason: 'Payment failed or cancelled',
      },
      { correlationId: existingPayment.order.id },
    );

    const outboxRecord = this.outboxRepository.create({
      aggregateType: 'PAYMENT',
      aggregateId: existingPayment.order.id,
      eventType: EventPattern.PAYMENT_FAILED,
      payload: paymentFailedPayload,
      status: OutboxStatus.PENDING,
    });
    await this.outboxRepository.save(outboxRecord);

    setTimeout(() => {
      this.outboxPublisher.publishPendingEvents().catch(() => {});
    }, 0);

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
