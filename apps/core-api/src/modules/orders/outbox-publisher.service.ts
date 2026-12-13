import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { runWithTraceparent } from '@shopsphere/telemetry';
import { firstValueFrom, timeout } from 'rxjs';
import { DataSource } from 'typeorm';
import { OutboxEntity, OutboxStatus } from './outbox.entity';

@Injectable()
export class OutboxPublisherService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxPublisherService.name);
  private timer: NodeJS.Timeout | null = null;
  private isProcessing = false;

  constructor(
    private readonly dataSource: DataSource,
    @Inject('INVENTORY_SERVICE')
    private readonly kafkaClient: ClientProxy,
  ) {}

  async onModuleInit() {
    this.logger.log(
      'Starting Outbox Polling Publisher worker (interval: 1000ms, FOR UPDATE SKIP LOCKED)...',
    );
    try {
      await this.kafkaClient.connect();
      this.logger.log(
        '[Kafka] OutboxPublisher connected successfully to Redpanda/Kafka broker',
      );
    } catch (err: any) {
      this.logger.warn(
        `[Kafka] Could not connect OutboxPublisher to Kafka broker: ${err.message}`,
      );
    }

    this.timer = setInterval(() => {
      this.publishPendingEvents().catch((err) => {
        this.logger.error(
          `Error in outbox publisher polling: ${err.message}`,
          err.stack,
        );
      });
    }, 1000);
  }

  async onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    await this.kafkaClient.close();
  }

  async publishPendingEvents(): Promise<number> {
    if (this.isProcessing) {
      return 0;
    }

    this.isProcessing = true;

    try {
      return await this.dataSource.transaction(async (manager) => {
        const outboxRepo = manager.getRepository(OutboxEntity);

        // Multi-replica safe: SELECT ... FOR UPDATE SKIP LOCKED ensures concurrent pods
        // claim disjoint batches and never duplicate-publish the same Outbox row.
        const pendingEvents = await outboxRepo
          .createQueryBuilder('outbox')
          .setLock('pessimistic_write')
          .setOnLocked('skip_locked')
          .where('outbox.status = :status', { status: OutboxStatus.PENDING })
          .orderBy('outbox.createdAt', 'ASC')
          .take(50)
          .getMany();

        if (pendingEvents.length === 0) {
          return 0;
        }

        this.logger.log(
          `[Transactional Outbox] Claimed ${pendingEvents.length} pending events to publish to Kafka`,
        );

        let publishedCount = 0;

        for (const event of pendingEvents) {
          try {
            this.logger.log(
              `[Transactional Outbox -> Kafka] Emitting topic "${event.eventType}" (ID: ${event.id}, Key: ${event.aggregateId})`,
            );

            // Restore W3C trace context from Outbox payload & await broker ack
            await runWithTraceparent(
              event.payload?.traceparent,
              `outbox.publish:${event.eventType}`,
              async () => {
                await firstValueFrom(
                  this.kafkaClient
                    .emit(event.eventType, {
                      ...event.payload,
                      eventId: event.payload?.eventId ?? event.id,
                      timestamp: event.createdAt.toISOString(),
                    })
                    .pipe(timeout(5000)),
                );
              },
              {
                'messaging.system': 'kafka',
                'messaging.destination': event.eventType,
                'shopsphere.aggregate_id': event.aggregateId,
              },
            );

            event.status = OutboxStatus.PUBLISHED;
            event.publishedAt = new Date();
            event.error = null;
            await outboxRepo.save(event);
            publishedCount += 1;
          } catch (error: any) {
            event.retryCount += 1;
            event.error = error?.message ?? String(error);

            if (event.retryCount >= 5) {
              event.status = OutboxStatus.FAILED;
              this.logger.error(
                `[Transactional Outbox] Event ${event.id} exceeded max retries. Marked as FAILED.`,
              );
            } else {
              this.logger.warn(
                `[Transactional Outbox] Failed to publish event ${event.id} (Attempt ${event.retryCount}): ${event.error}`,
              );
            }

            await outboxRepo.save(event);
          }
        }

        return publishedCount;
      });
    } finally {
      this.isProcessing = false;
    }
  }
}
