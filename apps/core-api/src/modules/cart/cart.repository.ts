import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { EntityManager, Repository } from 'typeorm';

import { CartItemEntity } from './cart-item.entity';

@Injectable()
export class CartRepository {
  constructor(
    @InjectRepository(CartItemEntity)
    private readonly repository: Repository<CartItemEntity>,
  ) {}

  async findByUser(
    userId: string,
    manager?: EntityManager,
  ): Promise<CartItemEntity[]> {
    const repo = manager?.getRepository(CartItemEntity) ?? this.repository;

    return repo.find({
      where: { user: { id: userId } },
      relations: { user: true },
      order: { createdAt: 'DESC' },
    });
  }

  async findByUserAndProduct(
    userId: string,
    productId: string,
    manager?: EntityManager,
  ): Promise<CartItemEntity | null> {
    const repo = manager?.getRepository(CartItemEntity) ?? this.repository;

    return repo.findOne({
      where: {
        user: { id: userId },
        productId,
      },
      relations: { user: true },
    });
  }

  async create(
    data: Partial<CartItemEntity>,
    manager?: EntityManager,
  ): Promise<CartItemEntity> {
    const repo = manager?.getRepository(CartItemEntity) ?? this.repository;
    const item = repo.create({
      ...data,
      id: data.id ?? randomUUID(),
    });
    return repo.save(item);
  }

  async save(
    item: CartItemEntity,
    manager?: EntityManager,
  ): Promise<CartItemEntity> {
    const repo = manager?.getRepository(CartItemEntity) ?? this.repository;
    return repo.save(item);
  }

  async deleteByUserAndProduct(
    userId: string,
    productId: string,
    manager?: EntityManager,
  ): Promise<void> {
    const repo = manager?.getRepository(CartItemEntity) ?? this.repository;

    await repo.delete({
      user: { id: userId },
      productId,
    });
  }

  async clearByUser(userId: string, manager?: EntityManager): Promise<void> {
    const repo = manager?.getRepository(CartItemEntity) ?? this.repository;
    await repo.delete({ user: { id: userId } });
  }
}
