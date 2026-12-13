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
import {
  getActiveTraceparent,
  recordSagaEvent,
  runWithTraceparent,
} from '@shopsphere/telemetry';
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
    await runWithTraceparent(
      data.traceparent,
      `inventory.consume:${EventPattern.ORDER_CREATED}`,
      async () => {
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
              traceparent: getActiveTraceparent() ?? data.traceparent,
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
            {
              correlationId: data.correlationId ?? data.orderId,
              traceparent: getActiveTraceparent() ?? data.traceparent,
            },
          );

          await this.inventoryService.enqueueOutboxEvent(
            data.orderId,
            EventPattern.INVENTORY_RESERVATION_FAILED,
            failedEvent,
          );

          this.triggerOutboxFlush();
          recordSagaEvent(EventPattern.ORDER_CREATED, 'FAILED');
        }
      },
      { 'shopsphere.order_id': data.orderId },
    );
  }

  @SubscribeEvent(EventPattern.PAYMENT_COMPLETED)
  async handlePaymentCompleted(data: PaymentCompletedEvent) {
    await runWithTraceparent(
      data.traceparent,
      `inventory.consume:${EventPattern.PAYMENT_COMPLETED}`,
      async () => {
        this.logger.log(
          `[Kafka] Received ${EventPattern.PAYMENT_COMPLETED} for order ${data.orderId}. Confirming inventory...`,
        );
        await this.inventoryService.confirm(data.orderId, {
          emitOutboxEvent: true,
          correlationId: data.correlationId ?? data.orderId,
          traceparent: getActiveTraceparent() ?? data.traceparent,
        });
        this.triggerOutboxFlush();
        recordSagaEvent(EventPattern.PAYMENT_COMPLETED, 'SUCCESS');
      },
      { 'shopsphere.order_id': data.orderId },
    );
  }

  @SubscribeEvent(EventPattern.PAYMENT_FAILED)
  async handlePaymentFailed(data: PaymentFailedEvent) {
    await runWithTraceparent(
      data.traceparent,
      `inventory.consume:${EventPattern.PAYMENT_FAILED}`,
      async () => {
        this.logger.log(
          `[Kafka] Received ${EventPattern.PAYMENT_FAILED} for order ${data.orderId}. Releasing inventory...`,
        );
        await this.inventoryService.release(
          data.orderId,
          data.reason,
          {
            emitOutboxEvent: true,
            correlationId: data.correlationId ?? data.orderId,
            traceparent: getActiveTraceparent() ?? data.traceparent,
          },
          ReservationStatus.CANCELLED,
        );
        this.triggerOutboxFlush();
        recordSagaEvent(EventPattern.PAYMENT_FAILED, 'SUCCESS');
      },
      { 'shopsphere.order_id': data.orderId },
    );
  }

  @SubscribeEvent(EventPattern.ORDER_EXPIRED)
  async handleOrderExpired(data: OrderExpiredEvent) {
    await runWithTraceparent(
      data.traceparent,
      `inventory.consume:${EventPattern.ORDER_EXPIRED}`,
      async () => {
        this.logger.log(
          `[Kafka] Received ${EventPattern.ORDER_EXPIRED} for order ${data.orderId}. Releasing expired reservation...`,
        );
        await this.inventoryService.release(
          data.orderId,
          data.reason,
          {
            emitOutboxEvent: true,
            correlationId: data.correlationId ?? data.orderId,
            traceparent: getActiveTraceparent() ?? data.traceparent,
          },
          ReservationStatus.EXPIRED,
        );
        this.triggerOutboxFlush();
        recordSagaEvent(EventPattern.ORDER_EXPIRED, 'SUCCESS');
      },
      { 'shopsphere.order_id': data.orderId },
    );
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
