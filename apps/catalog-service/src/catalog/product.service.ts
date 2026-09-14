import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';

import { ProductRepository } from './product.repository';
import { ProductEntity } from './product.entity';
import { RedisService } from '../redis/redis.service';

@Injectable()
export class ProductService {
  private readonly logger = new Logger(ProductService.name);

  constructor(
    private readonly productRepository: ProductRepository,
    private readonly redisService: RedisService,
  ) {}

  async findAll(manager?: EntityManager): Promise<ProductEntity[]> {
    return this.productRepository.findAll(manager);
  }

  async findById(id: string, manager?: EntityManager): Promise<ProductEntity> {
    if (!manager) {
      const cached = await this.redisService.get<ProductEntity>(`product:${id}`);
      if (cached) {
        this.logger.debug(`[Cache HIT] product:${id}`);
        return cached;
      }
    }

    const product = await this.productRepository.findById(id, manager);

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    if (!manager) {
      await this.redisService.set(`product:${id}`, product, 60);
      this.logger.debug(`[Cache SET] product:${id} (TTL: 60s)`);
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

    // In a transaction (manager present), read straight from DB
    if (manager) {
      return this.productRepository.findByIds(ids, manager);
    }

    const cachedList: ProductEntity[] = [];
    const missingIds: string[] = [];

    for (const id of ids) {
      const cached = await this.redisService.get<ProductEntity>(`product:${id}`);
      if (cached) {
        cachedList.push(cached);
      } else {
        missingIds.push(id);
      }
    }

    if (missingIds.length === 0) {
      return cachedList;
    }

    const dbProducts = await this.productRepository.findByIds(missingIds, manager);
    for (const product of dbProducts) {
      await this.redisService.set(`product:${product.id}`, product, 60);
    }

    return [...cachedList, ...dbProducts];
  }

  async create(
    data: Partial<ProductEntity>,
    manager?: EntityManager,
  ): Promise<ProductEntity> {
    const product = await this.productRepository.create(data, manager);
    if (product?.id && !manager) {
      await this.redisService.set(`product:${product.id}`, product, 60);
    }
    return product;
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

    // Invalidate Cache
    await this.redisService.del(`product:${id}`);
    this.logger.debug(`[Cache INVALIDATED] product:${id}`);

    return product;
  }
}
