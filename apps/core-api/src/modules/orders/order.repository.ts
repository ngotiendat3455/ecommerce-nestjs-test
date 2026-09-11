import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { EntityManager, Repository } from 'typeorm';

import { OrderEntity } from './order.entity';
import { OrderItemEntity } from './order-item.entity';

@Injectable()
export class OrderRepository {
  constructor(
    @InjectRepository(OrderEntity)
    private readonly orderRepository: Repository<OrderEntity>,
    @InjectRepository(OrderItemEntity)
    private readonly orderItemRepository: Repository<OrderItemEntity>,
  ) {}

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
    const orderRepo =
      manager?.getRepository(OrderEntity) ?? this.orderRepository;
    const itemRepo =
      manager?.getRepository(OrderItemEntity) ?? this.orderItemRepository;

    const order = orderRepo.create({
      id: randomUUID(),
      user: { id: userId },
      status: 'PENDING',
      totalAmount,
    });

    const savedOrder = await orderRepo.save(order);

    const orderItems = items.map((item) =>
      itemRepo.create({
        id: randomUUID(),
        order: savedOrder,
        productId: item.productId,
        productName: item.productName,
        unitPrice: item.unitPrice,
        quantity: item.quantity,
      }),
    );

    await itemRepo.save(orderItems);

    const createdOrder = await orderRepo.findOne({
      where: { id: savedOrder.id },
      relations: { items: true, user: true },
    });

    if (!createdOrder) {
      throw new Error('Order could not be created');
    }

    return createdOrder;
  }

  async findByUser(
    userId: string,
    manager?: EntityManager,
  ): Promise<OrderEntity[]> {
    const repo = manager?.getRepository(OrderEntity) ?? this.orderRepository;

    return repo.find({
      where: { user: { id: userId } },
      relations: { items: true, user: true },
      order: { createdAt: 'DESC' },
    });
  }

  async findById(
    id: string,
    manager?: EntityManager,
  ): Promise<OrderEntity | null> {
    const repo = manager?.getRepository(OrderEntity) ?? this.orderRepository;

    return repo.findOne({
      where: { id },
      relations: { items: true, user: true },
    });
  }

  async updateStatus(
    id: string,
    status: string,
    manager?: EntityManager,
  ): Promise<OrderEntity | null> {
    const repo = manager?.getRepository(OrderEntity) ?? this.orderRepository;
    await repo.update(id, { status });

    return this.findById(id, manager);
  }
}
