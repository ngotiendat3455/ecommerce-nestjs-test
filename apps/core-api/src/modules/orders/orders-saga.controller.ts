import { Controller, Logger } from '@nestjs/common';
import { EventPattern as SubscribeEvent } from '@nestjs/microservices';
import { EventPattern } from '@shopsphere/contracts';
import type {
  InventoryReservedEvent,
  InventoryReservationFailedEvent,
  InventoryConfirmedEvent,
  InventoryReleasedEvent,
} from '@shopsphere/contracts';
import { OrdersService } from './orders.service';

@Controller()
export class OrdersSagaController {
  private readonly logger = new Logger(OrdersSagaController.name);

  constructor(private readonly ordersService: OrdersService) {}

  @SubscribeEvent(EventPattern.INVENTORY_RESERVED)
  async handleInventoryReserved(data: InventoryReservedEvent) {
    this.logger.log(
      `Saga [InventoryReserved]: Stock reserved for order ${data.orderId}`,
    );
  }

  @SubscribeEvent(EventPattern.INVENTORY_RESERVATION_FAILED)
  async handleInventoryReservationFailed(
    data: InventoryReservationFailedEvent,
  ) {
    this.logger.warn(
      `Saga [InventoryReservationFailed]: Cancelling order ${data.orderId}. Reason: ${data.reason}`,
    );
    await this.ordersService.updateOrderStatus(data.orderId, 'CANCELLED');
  }

  @SubscribeEvent(EventPattern.INVENTORY_CONFIRMED)
  async handleInventoryConfirmed(data: InventoryConfirmedEvent) {
    this.logger.log(
      `Saga [InventoryConfirmed]: Inventory committed for order ${data.orderId}`,
    );
  }

  @SubscribeEvent(EventPattern.INVENTORY_RELEASED)
  async handleInventoryReleased(data: InventoryReleasedEvent) {
    this.logger.log(
      `Saga [InventoryReleased]: Inventory returned to stock for order ${data.orderId}`,
    );
  }
}
