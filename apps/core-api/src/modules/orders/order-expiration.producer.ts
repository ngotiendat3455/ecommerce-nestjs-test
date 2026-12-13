import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';

export const ORDER_EXPIRATION_QUEUE = 'order-expiration';
export const EXPIRE_UNPAID_ORDER_JOB = 'expire-unpaid-order';
export const SWEEP_EXPIRED_ORDERS_JOB = 'sweep-expired-orders';

export interface ExpireOrderJobPayload {
  orderId: string;
}

@Injectable()
export class OrderExpirationProducer {
  private readonly logger = new Logger(OrderExpirationProducer.name);
  private readonly defaultTtlMs: number;

  constructor(
    @InjectQueue(ORDER_EXPIRATION_QUEUE)
    private readonly expirationQueue: Queue<ExpireOrderJobPayload>,
    configService: ConfigService,
  ) {
    // Default 5 minutes (300,000 ms), overridable via ORDER_EXPIRATION_TTL_MS for testing
    this.defaultTtlMs = Number(
      configService.get<string>('ORDER_EXPIRATION_TTL_MS', '300000'),
    );
  }

  getExpirationTtlMs(): number {
    return this.defaultTtlMs;
  }

  async scheduleExpiration(orderId: string, ttlMs?: number): Promise<void> {
    const delay = ttlMs ?? this.defaultTtlMs;
    const jobId = `expire-order-${orderId}`;

    try {
      await this.expirationQueue.add(
        EXPIRE_UNPAID_ORDER_JOB,
        { orderId },
        {
          jobId,
          delay,
          attempts: 5,
          backoff: { type: 'exponential', delay: 2000 },
          removeOnComplete: { age: 3600, count: 1000 },
          removeOnFail: { age: 86400, count: 5000 },
        },
      );
      this.logger.log(
        `[BullMQ] Scheduled unpaid-order expiration for ${orderId} in ${delay}ms (jobId=${jobId})`,
      );
    } catch (error: any) {
      // Non-fatal: the worker's 60s safety-net sweeper will still expire orders past expires_at
      this.logger.warn(
        `[BullMQ] Failed to schedule expiration job for ${orderId}: ${error?.message}`,
      );
    }
  }

  async cancelExpiration(orderId: string): Promise<void> {
    const jobId = `expire-order-${orderId}`;
    try {
      const job = await this.expirationQueue.getJob(jobId);
      if (job) {
        await job.remove();
        this.logger.debug(
          `[BullMQ] Removed pending expiration job ${jobId} after payment update`,
        );
      }
    } catch (error: any) {
      this.logger.warn(
        `[BullMQ] Failed to remove expiration job ${jobId}: ${error?.message}`,
      );
    }
  }
}
