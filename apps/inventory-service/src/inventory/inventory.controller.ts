import {
  Body,
  Controller,
  Inject,
  Logger,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import {
  ClientProxy,
  EventPattern as SubscribeEvent,
  GrpcMethod,
} from '@nestjs/microservices';
import { recordSagaEvent } from '@shopsphere/telemetry';
import { EventPattern } from '@shopsphere/contracts';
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
export class InventoryController {
  private readonly logger = new Logger(InventoryController.name);

  constructor(
    private readonly inventoryService: InventoryService,
    @Inject('CORE_SERVICE') private readonly coreClient: ClientProxy,
  ) {}

  @GrpcMethod('InventoryService', 'Reserve')
  reserveGrpc(dto: ReserveInventoryDto) {
    return this.inventoryService.reserve(dto);
  }

  @SubscribeEvent(EventPattern.ORDER_CREATED)
  async handleOrderCreated(data: OrderCreatedEvent) {
    this.logger.log(
      `[RabbitMQ] Received ${EventPattern.ORDER_CREATED} for order ${data.orderId}`,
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
        `[RabbitMQ] Stock reserved. Emitting ${EventPattern.INVENTORY_RESERVED} for order ${data.orderId}`,
      );
      this.coreClient.emit<any, InventoryReservedEvent>(
        EventPattern.INVENTORY_RESERVED,
        {
          reservationId: reservation.id,
          orderId: data.orderId,
          items: data.items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
          status: 'RESERVED',
        },
      );
      recordSagaEvent(EventPattern.ORDER_CREATED, 'SUCCESS');
    } catch (error: any) {
      this.logger.warn(
        `[RabbitMQ] Reservation failed for order ${data.orderId}: ${error?.message}`,
      );
      this.coreClient.emit<any, InventoryReservationFailedEvent>(
        EventPattern.INVENTORY_RESERVATION_FAILED,
        {
          orderId: data.orderId,
          reason: error?.message ?? 'Insufficient inventory',
        },
      );
      recordSagaEvent(EventPattern.ORDER_CREATED, 'FAILED');
    }
  }

  @SubscribeEvent(EventPattern.PAYMENT_COMPLETED)
  async handlePaymentCompleted(data: PaymentCompletedEvent) {
    this.logger.log(
      `[RabbitMQ] Received ${EventPattern.PAYMENT_COMPLETED} for order ${data.orderId}. Confirming inventory...`,
    );
    const reservation = await this.inventoryService.confirm(data.orderId);
    if (reservation) {
      this.logger.log(
        `[RabbitMQ] Emitting ${EventPattern.INVENTORY_CONFIRMED} for order ${data.orderId}`,
      );
      this.coreClient.emit<any, InventoryConfirmedEvent>(
        EventPattern.INVENTORY_CONFIRMED,
        {
          orderId: data.orderId,
          reservationId: reservation.id,
          status: 'CONFIRMED',
        },
      );
    }
    recordSagaEvent(EventPattern.PAYMENT_COMPLETED, 'SUCCESS');
  }

  @SubscribeEvent(EventPattern.PAYMENT_FAILED)
  async handlePaymentFailed(data: PaymentFailedEvent) {
    this.logger.log(
      `[RabbitMQ] Received ${EventPattern.PAYMENT_FAILED} for order ${data.orderId}. Releasing inventory...`,
    );
    const reservation = await this.inventoryService.release(
      data.orderId,
      data.reason,
    );
    if (reservation) {
      this.logger.log(
        `[RabbitMQ] Emitting ${EventPattern.INVENTORY_RELEASED} for order ${data.orderId}`,
      );
      this.coreClient.emit<any, InventoryReleasedEvent>(
        EventPattern.INVENTORY_RELEASED,
        {
          orderId: data.orderId,
          reason: data.reason,
          status: 'CANCELLED',
        },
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
