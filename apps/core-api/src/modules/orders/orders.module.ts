import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { OrderEntity } from './order.entity';
import { OrderItemEntity } from './order-item.entity';
import { OutboxEntity } from './outbox.entity';
import { OrderRepository } from './order.repository';
import { OrdersController } from './orders.controller';
import { OrdersSagaController } from './orders-saga.controller';
import { OrdersService } from './orders.service';
import { OutboxPublisherService } from './outbox-publisher.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([OrderEntity, OrderItemEntity, OutboxEntity]),
  ],
  controllers: [OrdersController, OrdersSagaController],
  providers: [OrdersService, OrderRepository, OutboxPublisherService],
  exports: [OrdersService, OutboxPublisherService],
})
export class OrdersModule {}

