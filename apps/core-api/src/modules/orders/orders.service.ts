import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { OrderStatus } from '@shopsphere/contracts';
import { EntityManager } from 'typeorm';

import { OrderEntity } from './order.entity';
import { OrderRepository } from './order.repository';

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(private readonly orderRepository: OrderRepository) {}

  async getOrders(
    userId: string,
    manager?: EntityManager,
  ): Promise<OrderEntity[]> {
    return this.orderRepository.findByUser(userId, manager);
  }

  async getOrder(
    userId: string,
    id: string,
    manager?: EntityManager,
  ): Promise<OrderEntity> {
    const order = await this.orderRepository.findById(id, manager);

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    if (order.user.id !== userId) {
      throw new NotFoundException('Order not found');
    }

    return order;
  }

  async createOrder(
    userId: string,
    totalAmount: string,
    items: Array<{
      productId: string;
      productName: string;
      unitPrice: string;
      quantity: number;
    }>,
    manager?: EntityManager,
  ): Promise<OrderEntity> {
    return this.orderRepository.createOrder(
      userId,
      totalAmount,
      items,
      manager,
    );
  }

  async updateStatus(
    userId: string,
    orderId: string,
    status: string,
    manager?: EntityManager,
  ): Promise<OrderEntity> {
    const order = await this.getOrder(userId, orderId, manager);
    const updatedOrder = await this.orderRepository.updateStatus(
      order.id,
      status,
      manager,
    );

    if (!updatedOrder) {
      throw new NotFoundException('Order not found');
    }

    return updatedOrder;
  }

  async updateOrderStatus(
    orderId: string,
    status: string,
    manager?: EntityManager,
  ): Promise<OrderEntity> {
    const updatedOrder = await this.orderRepository.updateStatus(
      orderId,
      status,
      manager,
    );

    if (!updatedOrder) {
      throw new NotFoundException('Order not found');
    }

    return updatedOrder;
  }

  async transitionOrderStatus(
    orderId: string,
    allowedFromStatuses: OrderStatus[],
    targetStatus: OrderStatus,
    manager?: EntityManager,
    options?: { expiresAt?: Date | null },
  ): Promise<boolean> {
    const result = await this.orderRepository.transitionStatusWithLock(
      orderId,
      allowedFromStatuses,
      targetStatus,
      manager,
      options,
    );

    if (!result.order) {
      this.logger.warn(
        `[OrderStateMachine] Order ${orderId} not found when transitioning to ${targetStatus}`,
      );
      return false;
    }

    if (!result.transitioned) {
      if (result.previousStatus === targetStatus) {
        this.logger.debug(
          `[OrderStateMachine] Order ${orderId} already in ${targetStatus} (idempotent skip)`,
        );
      } else {
        this.logger.warn(
          `[OrderStateMachine] Blocked invalid transition for order ${orderId}: ${result.previousStatus} -> ${targetStatus}`,
        );
      }
      return false;
    }

    this.logger.log(
      `[OrderStateMachine] Order ${orderId} transitioned: ${result.previousStatus} -> ${targetStatus}`,
    );
    return true;
  }
}
