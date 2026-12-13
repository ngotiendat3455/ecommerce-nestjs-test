import {
  Body,
  Controller,
  Logger,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import {
  EventPattern as SubscribeEvent,
  GrpcMethod,
} from '@nestjs/microservices';
import { recordSagaEvent } from '@shopsphere/telemetry';
import {
  createDomainEvent,
  EventPattern,
  ReservationStatus,
} from '@shopsphere/contracts';
import type {
  OrderCreatedEvent,
  OrderExpiredEvent,
  PaymentCompletedEvent,
  PaymentFailedEvent,
  InventoryReservationFailedEvent,
} from '@shopsphere/contracts';

import { ReserveInventoryDto } from './dto/reserve-inventory.dto';
import { SetStockDto } from './dto/set-stock.dto';
import { InventoryOutboxPublisherService } from './inventory-outbox-publisher.service';
import { InventoryService } from './inventory.service';

@Controller('inventory')
export class InventoryController {
  private readonly logger = new Logger(InventoryController.name);

  constructor(
    private readonly inventoryService: InventoryService,
    private readonly outboxPublisher: InventoryOutboxPublisherService,
  ) {}

  private triggerOutboxFlush(): void {
    setTimeout(() => {
      this.outboxPublisher.publishPendingEvents().catch((err) => {
        this.logger.warn(
          `Immediate inventory outbox publish failed: ${err?.message}`,
        );
      });
    }, 0);
  }

  @GrpcMethod('InventoryService', 'Reserve')
  reserveGrpc(dto: ReserveInventoryDto) {
    return this.inventoryService.reserve(dto);
  }

  @SubscribeEvent(EventPattern.ORDER_CREATED)
  async handleOrderCreated(data: OrderCreatedEvent) {
    this.logger.log(
      `[Kafka] Received ${EventPattern.ORDER_CREATED} for order ${data.orderId}`,
    );
    try {
      await this.inventoryService.reserve(
        {
          idempotencyKey: data.orderId,
          items: data.items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
        },
        {
          emitOutboxEvent: true,
          correlationId: data.correlationId ?? data.orderId,
        },
      );

      this.triggerOutboxFlush();
      recordSagaEvent(EventPattern.ORDER_CREATED, 'SUCCESS');
    } catch (error: any) {
      this.logger.warn(
        `[Kafka] Reservation failed for order ${data.orderId}: ${error?.message}`,
      );
      const failedEvent: InventoryReservationFailedEvent = createDomainEvent(
        'inventory-service',
        {
          orderId: data.orderId,
          reason: error?.message ?? 'Insufficient inventory',
        },
        { correlationId: data.correlationId ?? data.orderId },
      );

      await this.inventoryService.enqueueOutboxEvent(
        data.orderId,
        EventPattern.INVENTORY_RESERVATION_FAILED,
        failedEvent,
      );

      this.triggerOutboxFlush();
      recordSagaEvent(EventPattern.ORDER_CREATED, 'FAILED');
    }
  }

  @SubscribeEvent(EventPattern.PAYMENT_COMPLETED)
  async handlePaymentCompleted(data: PaymentCompletedEvent) {
    this.logger.log(
      `[Kafka] Received ${EventPattern.PAYMENT_COMPLETED} for order ${data.orderId}. Confirming inventory...`,
    );
    await this.inventoryService.confirm(data.orderId, {
      emitOutboxEvent: true,
      correlationId: data.correlationId ?? data.orderId,
    });
    this.triggerOutboxFlush();
    recordSagaEvent(EventPattern.PAYMENT_COMPLETED, 'SUCCESS');
  }

  @SubscribeEvent(EventPattern.PAYMENT_FAILED)
  async handlePaymentFailed(data: PaymentFailedEvent) {
    this.logger.log(
      `[Kafka] Received ${EventPattern.PAYMENT_FAILED} for order ${data.orderId}. Releasing inventory...`,
    );
    await this.inventoryService.release(
      data.orderId,
      data.reason,
      {
        emitOutboxEvent: true,
        correlationId: data.correlationId ?? data.orderId,
      },
      ReservationStatus.CANCELLED,
    );
    this.triggerOutboxFlush();
    recordSagaEvent(EventPattern.PAYMENT_FAILED, 'SUCCESS');
  }

  @SubscribeEvent(EventPattern.ORDER_EXPIRED)
  async handleOrderExpired(data: OrderExpiredEvent) {
    this.logger.log(
      `[Kafka] Received ${EventPattern.ORDER_EXPIRED} for order ${data.orderId}. Releasing expired reservation...`,
    );
    await this.inventoryService.release(
      data.orderId,
      data.reason,
      {
        emitOutboxEvent: true,
        correlationId: data.correlationId ?? data.orderId,
      },
      ReservationStatus.EXPIRED,
    );
    this.triggerOutboxFlush();
    recordSagaEvent(EventPattern.ORDER_EXPIRED, 'SUCCESS');
  }

  @Post('reservations')
  reserve(@Body() dto: ReserveInventoryDto) {
    return this.inventoryService.reserve(dto);
  }

  @Put(':productId')
  setStock(
    @Param('productId', new ParseUUIDPipe()) productId: string,
    @Body() dto: SetStockDto,
  ) {
    return this.inventoryService.setStock({ ...dto, productId });
  }
}
