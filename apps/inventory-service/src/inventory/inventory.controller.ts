import {
  Body,
  Controller,
  Inject,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import {
  ClientKafka,
  ClientProxy,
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
  PaymentCompletedEvent,
  PaymentFailedEvent,
  InventoryReservedEvent,
  InventoryReservationFailedEvent,
  InventoryConfirmedEvent,
  InventoryReleasedEvent,
} from '@shopsphere/contracts';

import { ReserveInventoryDto } from './dto/reserve-inventory.dto';
import { SetStockDto } from './dto/set-stock.dto';
import { InventoryService } from './inventory.service';

@Controller('inventory')
export class InventoryController implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(InventoryController.name);

  constructor(
    private readonly inventoryService: InventoryService,
    @Inject('CORE_SERVICE') private readonly coreClient: ClientProxy,
  ) {}

  async onModuleInit() {
    this.logger.log('[Kafka] Connecting CORE_SERVICE ClientProxy to Redpanda/Kafka...');
    try {
      await this.coreClient.connect();
      this.logger.log('[Kafka] CORE_SERVICE ClientProxy connected successfully to Redpanda');
    } catch (e: any) {
      this.logger.warn(`[Kafka] CORE_SERVICE ClientProxy connection error: ${e.message}`);
    }
  }

  async onModuleDestroy() {
    await this.coreClient.close();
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
      const reservation = await this.inventoryService.reserve({
        idempotencyKey: data.orderId,
        items: data.items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
        })),
      });

      this.logger.log(
        `[Kafka] Stock reserved. Emitting ${EventPattern.INVENTORY_RESERVED} to Redpanda for order ${data.orderId}`,
      );
      const reservedEvent: InventoryReservedEvent = createDomainEvent(
        'inventory-service',
        {
          reservationId: reservation.id,
          orderId: data.orderId,
          items: data.items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
          status: ReservationStatus.RESERVED,
        },
        { correlationId: data.correlationId ?? data.orderId },
      );

      this.coreClient.emit<any, InventoryReservedEvent>(
        EventPattern.INVENTORY_RESERVED,
        reservedEvent,
      );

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

      this.coreClient.emit<any, InventoryReservationFailedEvent>(
        EventPattern.INVENTORY_RESERVATION_FAILED,
        failedEvent,
      );

      recordSagaEvent(EventPattern.ORDER_CREATED, 'FAILED');
    }
  }

  @SubscribeEvent(EventPattern.PAYMENT_COMPLETED)
  async handlePaymentCompleted(data: PaymentCompletedEvent) {
    this.logger.log(
      `[Kafka] Received ${EventPattern.PAYMENT_COMPLETED} for order ${data.orderId}. Confirming inventory...`,
    );
    const reservation = await this.inventoryService.confirm(data.orderId);
    if (reservation) {
      this.logger.log(
        `[Kafka] Emitting ${EventPattern.INVENTORY_CONFIRMED} to Redpanda for order ${data.orderId}`,
      );
      const confirmedEvent: InventoryConfirmedEvent = createDomainEvent(
        'inventory-service',
        {
          orderId: data.orderId,
          reservationId: reservation.id,
          status: ReservationStatus.CONFIRMED,
        },
        { correlationId: data.correlationId ?? data.orderId },
      );

      this.coreClient.emit<any, InventoryConfirmedEvent>(
        EventPattern.INVENTORY_CONFIRMED,
        confirmedEvent,
      );
    }
    recordSagaEvent(EventPattern.PAYMENT_COMPLETED, 'SUCCESS');
  }

  @SubscribeEvent(EventPattern.PAYMENT_FAILED)
  async handlePaymentFailed(data: PaymentFailedEvent) {
    this.logger.log(
      `[Kafka] Received ${EventPattern.PAYMENT_FAILED} for order ${data.orderId}. Releasing inventory...`,
    );
    const reservation = await this.inventoryService.release(
      data.orderId,
      data.reason,
    );
    if (reservation) {
      this.logger.log(
        `[Kafka] Emitting Compensating Event ${EventPattern.INVENTORY_RELEASED} to Redpanda for order ${data.orderId}`,
      );
      const releasedEvent: InventoryReleasedEvent = createDomainEvent(
        'inventory-service',
        {
          orderId: data.orderId,
          reason: data.reason,
          status: ReservationStatus.CANCELLED,
        },
        { correlationId: data.correlationId ?? data.orderId },
      );

      this.coreClient.emit<any, InventoryReleasedEvent>(
        EventPattern.INVENTORY_RELEASED,
        releasedEvent,
      );
    }
    recordSagaEvent(EventPattern.PAYMENT_FAILED, 'SUCCESS');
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
