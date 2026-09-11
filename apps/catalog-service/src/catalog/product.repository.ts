import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';

import { ProductEntity } from './product.entity';
import { randomUUID } from 'crypto';

@Injectable()
export class ProductRepository {
  constructor(
    @InjectRepository(ProductEntity)
    private readonly repository: Repository<ProductEntity>,
  ) {}

  async findAll(manager?: EntityManager): Promise<ProductEntity[]> {
    const repo = manager?.getRepository(ProductEntity) ?? this.repository;

    return repo.find({
      where: {
        active: true,
      },
      order: {
        createdAt: 'DESC',
      },
    });
  }

  async findById(
    id: string,
    manager?: EntityManager,
  ): Promise<ProductEntity | null> {
    const repo = manager?.getRepository(ProductEntity) ?? this.repository;

    return repo.findOne({
      where: {
        id,
        active: true,
      },
    });
  }

  async findByIds(
    ids: string[],
    manager?: EntityManager,
  ): Promise<ProductEntity[]> {
    const repo = manager?.getRepository(ProductEntity) ?? this.repository;

    return repo.find({
      where: {
        id: In(ids),
        active: true,
      },
    });
  }

  async create(
    product: Partial<ProductEntity>,
    manager?: EntityManager,
  ): Promise<ProductEntity> {
    const repo = manager?.getRepository(ProductEntity) ?? this.repository;
    const entity = repo.create({
      ...product,
      id: product.id ?? randomUUID(),
    });

    return repo.save(entity);
  }

  async update(
    id: string,
    data: Partial<ProductEntity>,
    manager?: EntityManager,
  ): Promise<ProductEntity | null> {
    const repo = manager?.getRepository(ProductEntity) ?? this.repository;
    await repo.update(id, data);

    return this.findById(id, manager);
  }
}
