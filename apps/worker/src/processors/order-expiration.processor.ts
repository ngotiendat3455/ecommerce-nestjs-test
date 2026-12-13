import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import {
  createDomainEvent,
  EventPattern,
  OrderExpiredEvent,
  OrderStatus,
} from '@shopsphere/contracts';
import { Job, UnrecoverableError } from 'bullmq';
import { DataSource } from 'typeorm';

import { WorkerOrderEntity } from '../entities/worker-order.entity';
import {
  WorkerOutboxEntity,
  WorkerOutboxStatus,
} from '../entities/worker-outbox.entity';

export const ORDER_EXPIRATION_QUEUE = 'order-expiration';
export const EXPIRE_UNPAID_ORDER_JOB = 'expire-unpaid-order';
export const SWEEP_EXPIRED_ORDERS_JOB = 'sweep-expired-orders';

export interface ExpireOrderJobPayload {
  orderId: string;
}

@Processor(ORDER_EXPIRATION_QUEUE, {
  concurrency: 10,
})
export class OrderExpirationProcessor extends WorkerHost {
  private readonly logger = new Logger(OrderExpirationProcessor.name);

  constructor(private readonly dataSource: DataSource) {
    super();
  }

  async process(job: Job<ExpireOrderJobPayload>): Promise<void> {
    if (job.name === SWEEP_EXPIRED_ORDERS_JOB) {
      await this.sweepOverdueOrders();
      return;
    }

    if (job.name === EXPIRE_UNPAID_ORDER_JOB) {
      const orderId = job.data?.orderId;
      if (!orderId) {
        throw new UnrecoverableError('Missing orderId in job payload');
      }
      await this.expireSingleOrder(orderId, 'PAYMENT_TIMEOUT_5M');
      return;
    }

    this.logger.warn(`[BullMQ] Ignoring unknown job name: ${job.name}`);
  }

  private async expireSingleOrder(
    orderId: string,
    reason: string,
  ): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const orderRepo = manager.getRepository(WorkerOrderEntity);
      const outboxRepo = manager.getRepository(WorkerOutboxEntity);

      // Lock Order row to serialize against concurrent PaymentsService.markSuccess()
      const order = await orderRepo
        .createQueryBuilder('order')
        .setLock('pessimistic_write')
        .where('order.id = :orderId', { orderId })
        .getOne();

      if (!order) {
        this.logger.warn(
          `[OrderExpiration] Order ${orderId} not found — skipping`,
        );
        return false;
      }

      const expirableStatuses: string[] = [
        OrderStatus.AWAITING_PAYMENT,
        OrderStatus.PENDING,
      ];

      if (!expirableStatuses.includes(order.status)) {
        this.logger.debug(
          `[OrderExpiration] Order ${orderId} is already in status ${order.status} — idempotent skip`,
        );
        return false;
      }

      order.status = OrderStatus.EXPIRED;
      await orderRepo.save(order);

      const expiredEvent: OrderExpiredEvent = createDomainEvent(
        'shopsphere-worker',
        {
          orderId: order.id,
          reason,
        },
        { correlationId: order.id },
      );

      await outboxRepo.save(
        outboxRepo.create({
          aggregateType: 'ORDER',
          aggregateId: order.id,
          eventType: EventPattern.ORDER_EXPIRED,
          payload: expiredEvent,
          status: WorkerOutboxStatus.PENDING,
        }),
      );

      this.logger.log(
        `[OrderExpiration] Expired unpaid order ${order.id} & stored ${EventPattern.ORDER_EXPIRED} in Outbox`,
      );
      return true;
    });
  }

  /**
   * Safety-net sweeper running every 60s via BullMQ Job Scheduler:
   * catches any overdue AWAITING_PAYMENT orders even if Redis lost delayed jobs.
   */
  private async sweepOverdueOrders(): Promise<number> {
    return this.dataSource.transaction(async (manager) => {
      const orderRepo = manager.getRepository(WorkerOrderEntity);
      const outboxRepo = manager.getRepository(WorkerOutboxEntity);

      const overdueOrders = await orderRepo
        .createQueryBuilder('order')
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .where('order.status = :status', {
          status: OrderStatus.AWAITING_PAYMENT,
        })
        .andWhere('order.expires_at IS NOT NULL')
        .andWhere('order.expires_at <= NOW()')
        .orderBy('order.expires_at', 'ASC')
        .take(50)
        .getMany();

      if (overdueOrders.length === 0) {
        return 0;
      }

      for (const order of overdueOrders) {
        order.status = OrderStatus.EXPIRED;
        await orderRepo.save(order);

        const expiredEvent: OrderExpiredEvent = createDomainEvent(
          'shopsphere-worker',
          {
            orderId: order.id,
            reason: 'PAYMENT_TIMEOUT_SWEEPER',
          },
          { correlationId: order.id },
        );

        await outboxRepo.save(
          outboxRepo.create({
            aggregateType: 'ORDER',
            aggregateId: order.id,
            eventType: EventPattern.ORDER_EXPIRED,
            payload: expiredEvent,
            status: WorkerOutboxStatus.PENDING,
          }),
        );
      }

      this.logger.log(
        `[OrderExpirationSweeper] Swept and expired ${overdueOrders.length} overdue unpaid orders`,
      );
      return overdueOrders.length;
    });
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job): void {
    this.logger.debug(`[BullMQ] Completed job ${job.id} (${job.name})`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error): void {
    this.logger.error(
      `[BullMQ] Job ${job?.id} (${job?.name}) failed on attempt ${job?.attemptsMade}: ${error.message}`,
    );
  }

  @OnWorkerEvent('stalled')
  onStalled(jobId: string): void {
    this.logger.warn(`[BullMQ] Job ${jobId} stalled and will be recovered`);
  }
}
