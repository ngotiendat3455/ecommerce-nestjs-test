import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { OrderEntity } from './order.entity';
import { OrderItemEntity } from './order-item.entity';
import {
  ORDER_EXPIRATION_QUEUE,
  OrderExpirationProducer,
} from './order-expiration.producer';
import { OutboxEntity } from './outbox.entity';
import { OrderRepository } from './order.repository';
import { OrdersController } from './orders.controller';
import { OrdersSagaController } from './orders-saga.controller';
import { OrdersService } from './orders.service';
import { OutboxPublisherService } from './outbox-publisher.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([OrderEntity, OrderItemEntity, OutboxEntity]),
    BullModule.registerQueue({ name: ORDER_EXPIRATION_QUEUE }),
  ],
  controllers: [OrdersController, OrdersSagaController],
  providers: [
    OrdersService,
    OrderRepository,
    OutboxPublisherService,
    OrderExpirationProducer,
  ],
  exports: [OrdersService, OutboxPublisherService, OrderExpirationProducer],
})
export class OrdersModule {}

