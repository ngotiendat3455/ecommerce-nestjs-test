import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OutboxEntity, OutboxStatus } from './outbox.entity';

@Injectable()
export class OutboxPublisherService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxPublisherService.name);
  private timer: NodeJS.Timeout | null = null;
  private isProcessing = false;

  constructor(
    @InjectRepository(OutboxEntity)
    private readonly outboxRepository: Repository<OutboxEntity>,
    @Inject('INVENTORY_SERVICE')
    private readonly kafkaClient: ClientProxy,
  ) {}

  async onModuleInit() {
    this.logger.log('Starting Outbox Polling Publisher worker (interval: 1000ms)...');
    try {
      await this.kafkaClient.connect();
      this.logger.log('[Kafka] OutboxPublisher connected successfully to Redpanda/Kafka broker');
    } catch (err: any) {
      this.logger.warn(`[Kafka] Could not connect OutboxPublisher to Kafka broker: ${err.message}`);
    }

    this.timer = setInterval(() => {
      this.publishPendingEvents().catch((err) => {
        this.logger.error(`Error in outbox publisher polling: ${err.message}`, err.stack);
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
      const pendingEvents = await this.outboxRepository.find({
        where: { status: OutboxStatus.PENDING },
        order: { createdAt: 'ASC' },
        take: 50,
      });

      if (pendingEvents.length === 0) {
        return 0;
      }

      this.logger.log(
        `[Transactional Outbox] Found ${pendingEvents.length} pending events to publish to Kafka`,
      );

      for (const event of pendingEvents) {
        try {
          this.logger.log(
            `[Transactional Outbox -> Kafka] Emitting topic "${event.eventType}" (ID: ${event.id}, Key: ${event.aggregateId})`,
          );

          // Emit trực tiếp tới Redpanda / Kafka thông qua NestJS Kafka ClientProxy
          this.kafkaClient.emit(event.eventType, {
            ...event.payload,
            eventId: event.id,
            timestamp: event.createdAt.toISOString(),
          });

          event.status = OutboxStatus.PUBLISHED;
          event.publishedAt = new Date();
          event.error = null;
          await this.outboxRepository.save(event);
        } catch (error: any) {
          event.retryCount += 1;
          event.error = error.message;

          if (event.retryCount >= 5) {
            event.status = OutboxStatus.FAILED;
            this.logger.error(
              `[Transactional Outbox] Event ${event.id} exceeded max retries. Marked as FAILED.`,
            );
          } else {
            this.logger.warn(
              `[Transactional Outbox] Failed to publish event ${event.id} (Attempt ${event.retryCount}): ${error.message}`,
            );
          }

          await this.outboxRepository.save(event);
        }
      }

      return pendingEvents.length;
    } finally {
      this.isProcessing = false;
    }
  }
}
