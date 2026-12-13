import { Controller, Logger } from '@nestjs/common';
import { EventPattern as SubscribeEvent } from '@nestjs/microservices';
import { recordSagaEvent, runWithTraceparent } from '@shopsphere/telemetry';
import { EventPattern, OrderStatus } from '@shopsphere/contracts';
import type {
  InventoryReservedEvent,
  InventoryReservationFailedEvent,
  InventoryConfirmedEvent,
  InventoryReleasedEvent,
} from '@shopsphere/contracts';
import { OrderExpirationProducer } from './order-expiration.producer';
import { OrdersService } from './orders.service';

@Controller()
export class OrdersSagaController {
  private readonly logger = new Logger(OrdersSagaController.name);

  constructor(
    private readonly ordersService: OrdersService,
    private readonly orderExpirationProducer: OrderExpirationProducer,
  ) {}

  @SubscribeEvent(EventPattern.INVENTORY_RESERVED)
  async handleInventoryReserved(data: InventoryReservedEvent) {
    await runWithTraceparent(
      data.traceparent,
      `saga.consume:${EventPattern.INVENTORY_RESERVED}`,
      async () => {
        this.logger.log(
          `Saga [InventoryReserved]: Stock reserved for order ${data.orderId}`,
        );
        const expiresAt = new Date(
          Date.now() + this.orderExpirationProducer.getExpirationTtlMs(),
        );
        const transitioned = await this.ordersService.transitionOrderStatus(
          data.orderId,
          [OrderStatus.PENDING_INVENTORY, OrderStatus.PENDING],
          OrderStatus.AWAITING_PAYMENT,
          undefined,
          { expiresAt },
        );
        if (transitioned) {
          await this.orderExpirationProducer.scheduleExpiration(data.orderId);
        }
        recordSagaEvent(EventPattern.INVENTORY_RESERVED, 'SUCCESS');
      },
      { 'shopsphere.order_id': data.orderId },
    );
  }

  @SubscribeEvent(EventPattern.INVENTORY_RESERVATION_FAILED)
  async handleInventoryReservationFailed(
    data: InventoryReservationFailedEvent,
  ) {
    await runWithTraceparent(
      data.traceparent,
      `saga.consume:${EventPattern.INVENTORY_RESERVATION_FAILED}`,
      async () => {
        this.logger.warn(
          `Saga [InventoryReservationFailed]: Cancelling order ${data.orderId}. Reason: ${data.reason}`,
        );
        await this.ordersService.transitionOrderStatus(
          data.orderId,
          [OrderStatus.PENDING_INVENTORY, OrderStatus.PENDING],
          OrderStatus.CANCELLED,
        );
        recordSagaEvent(EventPattern.INVENTORY_RESERVATION_FAILED, 'FAILED');
      },
      { 'shopsphere.order_id': data.orderId },
    );
  }

  @SubscribeEvent(EventPattern.INVENTORY_CONFIRMED)
  async handleInventoryConfirmed(data: InventoryConfirmedEvent) {
    await runWithTraceparent(
      data.traceparent,
      `saga.consume:${EventPattern.INVENTORY_CONFIRMED}`,
      async () => {
        this.logger.log(
          `Saga [InventoryConfirmed]: Inventory committed for order ${data.orderId}`,
        );
        await this.ordersService.transitionOrderStatus(
          data.orderId,
          [OrderStatus.PAID],
          OrderStatus.CONFIRMED,
        );
        recordSagaEvent(EventPattern.INVENTORY_CONFIRMED, 'SUCCESS');
      },
      { 'shopsphere.order_id': data.orderId },
    );
  }

  @SubscribeEvent(EventPattern.INVENTORY_RELEASED)
  async handleInventoryReleased(data: InventoryReleasedEvent) {
    await runWithTraceparent(
      data.traceparent,
      `saga.consume:${EventPattern.INVENTORY_RELEASED}`,
      async () => {
        this.logger.log(
          `Saga [InventoryReleased]: Inventory returned to stock for order ${data.orderId}`,
        );
        await this.ordersService.transitionOrderStatus(
          data.orderId,
          [OrderStatus.PAYMENT_FAILED, OrderStatus.EXPIRED],
          OrderStatus.CANCELLED,
        );
        recordSagaEvent(EventPattern.INVENTORY_RELEASED, 'SUCCESS');
      },
      { 'shopsphere.order_id': data.orderId },
    );
  }
}
