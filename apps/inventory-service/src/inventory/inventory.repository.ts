import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { InventoryEntity } from './inventory.entity';

@Injectable()
export class InventoryRepository {
  constructor(
    @InjectRepository(InventoryEntity)
    private readonly repository: Repository<InventoryEntity>,
  ) {}

  findForUpdate(productId: string) {
    return this.repository
      .createQueryBuilder('inventory')
      .setLock('pessimistic_write')
      .where('inventory.product_id = :productId', { productId })
      .getOne();
  }

  save(inventory: InventoryEntity) {
    return this.repository.save(inventory);
  }
}
