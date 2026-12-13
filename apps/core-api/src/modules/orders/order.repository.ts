import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { OrderStatus } from '@shopsphere/contracts';
import { randomUUID } from 'crypto';
import { DataSource, EntityManager, Repository } from 'typeorm';

import { OrderEntity } from './order.entity';
import { OrderItemEntity } from './order-item.entity';

@Injectable()
export class OrderRepository {
  constructor(
    private readonly dataSource: DataSource,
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
      status: OrderStatus.PENDING_INVENTORY,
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

  async transitionStatusWithLock(
    orderId: string,
    allowedFromStatuses: OrderStatus[],
    targetStatus: OrderStatus,
    externalManager?: EntityManager,
    options?: { expiresAt?: Date | null },
  ): Promise<{
    transitioned: boolean;
    previousStatus: string | null;
    order: OrderEntity | null;
  }> {
    const run = async (manager: EntityManager) => {
      const repo = manager.getRepository(OrderEntity);
      const locked = await repo
        .createQueryBuilder('order')
        .setLock('pessimistic_write')
        .where('order.id = :orderId', { orderId })
        .getOne();

      if (!locked) {
        return { transitioned: false, previousStatus: null, order: null };
      }

      const previousStatus = locked.status;
      if (previousStatus === targetStatus) {
        return { transitioned: false, previousStatus, order: locked };
      }

      if (!allowedFromStatuses.includes(previousStatus as OrderStatus)) {
        return { transitioned: false, previousStatus, order: locked };
      }

      locked.status = targetStatus;
      if (options && 'expiresAt' in options) {
        locked.expiresAt = options.expiresAt ?? null;
      }
      const saved = await repo.save(locked);
      return { transitioned: true, previousStatus, order: saved };
    };

    if (externalManager) {
      return run(externalManager);
    }
    return this.dataSource.transaction(run);
  }
}
