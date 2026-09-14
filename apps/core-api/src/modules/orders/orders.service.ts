import { Injectable, NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import { OrderEntity } from './order.entity';
import { OrderRepository } from './order.repository';

@Injectable()
export class OrdersService {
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
}
