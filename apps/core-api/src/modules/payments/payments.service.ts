import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  createDomainEvent,
  EventPattern,
  OrderStatus,
  PaymentCompletedEvent,
  PaymentFailedEvent,
  PaymentStatus,
} from '@shopsphere/contracts';
import { getActiveTraceparent } from '@shopsphere/telemetry';

import { OrderEntity } from '../orders/order.entity';
import { OrderExpirationProducer } from '../orders/order-expiration.producer';
import { OrdersService } from '../orders/orders.service';
import { OutboxEntity, OutboxStatus } from '../orders/outbox.entity';
import { OutboxPublisherService } from '../orders/outbox-publisher.service';
import { PaymentEntity } from './payment.entity';
import { PaymentRepository } from './payment.repository';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly paymentRepository: PaymentRepository,
    private readonly ordersService: OrdersService,
    private readonly outboxPublisher: OutboxPublisherService,
    private readonly orderExpirationProducer: OrderExpirationProducer,
  ) {}

  async createPendingPayment(
    orderId: string,
    amount: string,
    manager?: EntityManager,
  ): Promise<PaymentEntity> {
    return this.paymentRepository.createPayment(
      orderId,
      amount,
      PaymentStatus.PENDING,
      'INTERNAL',
      manager,
    );
  }

  async markSuccess(
    userId: string,
    paymentId: string,
    providerTransactionId?: string,
    externalManager?: EntityManager,
  ): Promise<PaymentEntity> {
    const run = async (manager: EntityManager): Promise<PaymentEntity> => {
      const existingPayment = await this.getOwnedPayment(
        userId,
        paymentId,
        manager,
      );

      // Lock the parent Order row to guard against concurrent payment / expiration / cancellation
      const orderRepo = manager.getRepository(OrderEntity);
      const lockedOrder = await orderRepo
        .createQueryBuilder('order')
        .setLock('pessimistic_write')
        .where('order.id = :orderId', { orderId: existingPayment.order.id })
        .getOne();

      if (!lockedOrder) {
        throw new NotFoundException('Order not found');
      }

      if (existingPayment.status === PaymentStatus.SUCCESS) {
        return existingPayment;
      }

      const payableStatuses: string[] = [
        OrderStatus.AWAITING_PAYMENT,
        OrderStatus.PENDING,
      ];
      if (!payableStatuses.includes(lockedOrder.status)) {
        throw new ConflictException(
          `Order ${lockedOrder.id} cannot be paid in status ${lockedOrder.status}`,
        );
      }

      const payment = await this.paymentRepository.updateStatus(
        paymentId,
        PaymentStatus.SUCCESS,
        providerTransactionId,
        manager,
      );

      if (!payment) {
        throw new NotFoundException('Payment not found');
      }

      await this.ordersService.updateOrderStatus(
        lockedOrder.id,
        OrderStatus.PAID,
        manager,
      );

      const paymentCompletedPayload: PaymentCompletedEvent = createDomainEvent(
        'core-api',
        {
          paymentId: payment.id,
          orderId: lockedOrder.id,
          amount: payment.amount,
          transactionId: providerTransactionId ?? 'manual-success',
        },
        {
          correlationId: lockedOrder.id,
          traceparent: getActiveTraceparent(),
        },
      );

      // Save Outbox row INSIDE the exact same ACID transaction (using manager)
      const outboxRepo = manager.getRepository(OutboxEntity);
      const outboxRecord = outboxRepo.create({
        aggregateType: 'PAYMENT',
        aggregateId: lockedOrder.id,
        eventType: EventPattern.PAYMENT_COMPLETED,
        payload: paymentCompletedPayload,
        status: OutboxStatus.PENDING,
      });
      await outboxRepo.save(outboxRecord);

      this.logger.log(
        `[Transactional Outbox] Stored ${EventPattern.PAYMENT_COMPLETED} for order ${lockedOrder.id} inside ACID tx`,
      );

      return payment;
    };

    const result = externalManager
      ? await run(externalManager)
      : await this.dataSource.transaction(run);

    // Trigger immediate publish & cancel pending 5m expiration job AFTER tx commits
    setTimeout(() => {
      this.outboxPublisher.publishPendingEvents().catch((err) => {
        this.logger.warn(`Immediate outbox publish failed: ${err?.message}`);
      });
      if (result.order?.id) {
        this.orderExpirationProducer
          .cancelExpiration(result.order.id)
          .catch(() => {});
      }
    }, 0);

    return result;
  }

  async markFailed(
    userId: string,
    paymentId: string,
    externalManager?: EntityManager,
  ): Promise<PaymentEntity> {
    const run = async (manager: EntityManager): Promise<PaymentEntity> => {
      const existingPayment = await this.getOwnedPayment(
        userId,
        paymentId,
        manager,
      );

      const orderRepo = manager.getRepository(OrderEntity);
      const lockedOrder = await orderRepo
        .createQueryBuilder('order')
        .setLock('pessimistic_write')
        .where('order.id = :orderId', { orderId: existingPayment.order.id })
        .getOne();

      if (!lockedOrder) {
        throw new NotFoundException('Order not found');
      }

      if (existingPayment.status === PaymentStatus.FAILED) {
        return existingPayment;
      }

      const failableStatuses: string[] = [
        OrderStatus.AWAITING_PAYMENT,
        OrderStatus.PENDING,
        OrderStatus.PENDING_INVENTORY,
      ];
      if (!failableStatuses.includes(lockedOrder.status)) {
        throw new ConflictException(
          `Order ${lockedOrder.id} cannot be marked failed in status ${lockedOrder.status}`,
        );
      }

      const payment = await this.paymentRepository.updateStatus(
        paymentId,
        PaymentStatus.FAILED,
        undefined,
        manager,
      );

      if (!payment) {
        throw new NotFoundException('Payment not found');
      }

      await this.ordersService.updateOrderStatus(
        lockedOrder.id,
        OrderStatus.PAYMENT_FAILED,
        manager,
      );

      const paymentFailedPayload: PaymentFailedEvent = createDomainEvent(
        'core-api',
        {
          paymentId: payment.id,
          orderId: lockedOrder.id,
          reason: 'Payment failed or cancelled',
        },
        {
          correlationId: lockedOrder.id,
          traceparent: getActiveTraceparent(),
        },
      );

      // Save Outbox row INSIDE the exact same ACID transaction (using manager)
      const outboxRepo = manager.getRepository(OutboxEntity);
      const outboxRecord = outboxRepo.create({
        aggregateType: 'PAYMENT',
        aggregateId: lockedOrder.id,
        eventType: EventPattern.PAYMENT_FAILED,
        payload: paymentFailedPayload,
        status: OutboxStatus.PENDING,
      });
      await outboxRepo.save(outboxRecord);

      this.logger.log(
        `[Transactional Outbox] Stored ${EventPattern.PAYMENT_FAILED} for order ${lockedOrder.id} inside ACID tx`,
      );

      return payment;
    };

    const result = externalManager
      ? await run(externalManager)
      : await this.dataSource.transaction(run);

    setTimeout(() => {
      this.outboxPublisher.publishPendingEvents().catch((err) => {
        this.logger.warn(`Immediate outbox publish failed: ${err?.message}`);
      });
      if (result.order?.id) {
        this.orderExpirationProducer
          .cancelExpiration(result.order.id)
          .catch(() => {});
      }
    }, 0);

    return result;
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
