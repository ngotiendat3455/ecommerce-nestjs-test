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
import {
  InventoryOutboxEntity,
  InventoryOutboxStatus,
} from './inventory-outbox.entity';

@Injectable()
export class InventoryOutboxPublisherService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(InventoryOutboxPublisherService.name);
  private timer: NodeJS.Timeout | null = null;
  private isProcessing = false;

  constructor(
    private readonly dataSource: DataSource,
    @Inject('CORE_SERVICE')
    private readonly coreClient: ClientProxy,
  ) {}

  async onModuleInit() {
    this.logger.log(
      'Starting Inventory Outbox Polling Publisher (interval: 1000ms, FOR UPDATE SKIP LOCKED)...',
    );
    try {
      await this.coreClient.connect();
      this.logger.log(
        '[Kafka] InventoryOutboxPublisher connected successfully to Redpanda/Kafka',
      );
    } catch (err: any) {
      this.logger.warn(
        `[Kafka] InventoryOutboxPublisher connection error: ${err?.message}`,
      );
    }

    this.timer = setInterval(() => {
      this.publishPendingEvents().catch((err) => {
        this.logger.error(
          `Error in inventory outbox polling: ${err?.message}`,
          err?.stack,
        );
      });
    }, 1000);
  }

  async onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    await this.coreClient.close();
  }

  async publishPendingEvents(): Promise<number> {
    if (this.isProcessing) {
      return 0;
    }

    this.isProcessing = true;

    try {
      return await this.dataSource.transaction(async (manager) => {
        const outboxRepo = manager.getRepository(InventoryOutboxEntity);

        const pendingEvents = await outboxRepo
          .createQueryBuilder('outbox')
          .setLock('pessimistic_write')
          .setOnLocked('skip_locked')
          .where('outbox.status = :status', {
            status: InventoryOutboxStatus.PENDING,
          })
          .orderBy('outbox.createdAt', 'ASC')
          .take(50)
          .getMany();

        if (pendingEvents.length === 0) {
          return 0;
        }

        let publishedCount = 0;

        for (const event of pendingEvents) {
          try {
            await runWithTraceparent(
              event.payload?.traceparent,
              `inventory.outbox.publish:${event.eventType}`,
              async () => {
                await firstValueFrom(
                  this.coreClient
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

            event.status = InventoryOutboxStatus.PUBLISHED;
            event.publishedAt = new Date();
            event.error = null;
            await outboxRepo.save(event);
            publishedCount += 1;
          } catch (error: any) {
            event.retryCount += 1;
            event.error = error?.message ?? String(error);

            if (event.retryCount >= 5) {
              event.status = InventoryOutboxStatus.FAILED;
              this.logger.error(
                `[Inventory Outbox] Event ${event.id} exceeded max retries. Marked as FAILED.`,
              );
            } else {
              this.logger.warn(
                `[Inventory Outbox] Failed to publish event ${event.id} (Attempt ${event.retryCount}): ${event.error}`,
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
