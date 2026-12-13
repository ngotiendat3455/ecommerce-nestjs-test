import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { Logger, Module, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Queue } from 'bullmq';
import { resolve } from 'node:path';

import { WorkerOrderEntity } from './entities/worker-order.entity';
import { WorkerOutboxEntity } from './entities/worker-outbox.entity';
import {
  ORDER_EXPIRATION_QUEUE,
  OrderExpirationProcessor,
  SWEEP_EXPIRED_ORDERS_JOB,
} from './processors/order-expiration.processor';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        resolve(__dirname, '../../../.env'),
        resolve(__dirname, '../../.env'),
        resolve(process.cwd(), '.env'),
      ],
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('DB_HOST', 'localhost'),
        port: Number(config.get<string>('DB_PORT', '5432')),
        username: config.get<string>('DB_USERNAME', 'postgres'),
        password: config.get<string>('DB_PASSWORD', 'postgres'),
        database: config.get<string>('DB_NAME', 'shopsphere_core'),
        entities: [WorkerOrderEntity, WorkerOutboxEntity],
        synchronize: false,
        extra: {
          max: Number(config.get('DB_POOL_MAX', '10')),
          min: Number(config.get('DB_POOL_MIN', '1')),
          idleTimeoutMillis: 30_000,
          connectionTimeoutMillis: 3_000,
          statement_timeout: Number(
            config.get('DB_STATEMENT_TIMEOUT_MS', '5000'),
          ),
        },
      }),
    }),
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>('REDIS_HOST', 'localhost'),
          port: Number(config.get<string>('REDIS_PORT', '6379')),
        },
        defaultJobOptions: {
          attempts: 5,
          backoff: { type: 'exponential', delay: 2000 },
          removeOnComplete: { age: 3600, count: 1000 },
          removeOnFail: { age: 86400, count: 5000 },
        },
      }),
    }),
    BullModule.registerQueue({ name: ORDER_EXPIRATION_QUEUE }),
  ],
  providers: [OrderExpirationProcessor],
})
export class WorkerAppModule implements OnApplicationBootstrap {
  private readonly logger = new Logger(WorkerAppModule.name);

  constructor(
    @InjectQueue(ORDER_EXPIRATION_QUEUE)
    private readonly expirationQueue: Queue,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    // Register cluster-wide single repeatable safety-net sweeper every 60s
    await this.expirationQueue.upsertJobScheduler(
      'sweep-expired-orders-scheduler',
      { every: 60_000 },
      {
        name: SWEEP_EXPIRED_ORDERS_JOB,
        data: {},
        opts: {
          removeOnComplete: { count: 100 },
          removeOnFail: { count: 500 },
        },
      },
    );
    this.logger.log(
      '[BullMQ] Registered 60s safety-net sweeper for overdue unpaid orders',
    );
  }
}
