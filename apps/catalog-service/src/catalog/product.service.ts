import { Injectable, NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import { ProductRepository } from './product.repository';
import { ProductEntity } from './product.entity';

@Injectable()
export class ProductService {
  constructor(private readonly productRepository: ProductRepository) {}

  async findAll(manager?: EntityManager): Promise<ProductEntity[]> {
    return this.productRepository.findAll(manager);
  }

  async findById(id: string, manager?: EntityManager): Promise<ProductEntity> {
    const product = await this.productRepository.findById(id, manager);

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    return product;
  }

  async findByIds(
    ids: string[],
    manager?: EntityManager,
  ): Promise<ProductEntity[]> {
    if (!ids.length) {
      return [];
    }

    return this.productRepository.findByIds(ids, manager);
  }

  async create(
    data: Partial<ProductEntity>,
    manager?: EntityManager,
  ): Promise<ProductEntity> {
    return this.productRepository.create(data, manager);
  }

  async update(
    id: string,
    data: Partial<ProductEntity>,
    manager?: EntityManager,
  ): Promise<ProductEntity> {
    await this.findById(id, manager);

    const product = await this.productRepository.update(id, data, manager);

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    return product;
  }
}
