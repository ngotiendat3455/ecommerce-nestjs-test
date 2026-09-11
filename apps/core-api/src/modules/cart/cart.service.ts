import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { EntityManager } from 'typeorm';

import { CatalogClientService } from '../../shared/catalog/catalog-client.service';
import { UserEntity } from '../users/user.entity';
import { CartItemEntity } from './cart-item.entity';
import { CartRepository } from './cart.repository';

@Injectable()
export class CartService {
  constructor(
    private readonly cartRepository: CartRepository,
    private readonly catalogClientService: CatalogClientService,
  ) {}

  async getCart(
    userId: string,
    manager?: EntityManager,
  ): Promise<CartItemEntity[]> {
    return this.cartRepository.findByUser(userId, manager);
  }

  async clearCart(userId: string, manager?: EntityManager): Promise<void> {
    await this.cartRepository.clearByUser(userId, manager);
  }

  async addItem(
    userId: string,
    productId: string,
    quantity: number,
    manager?: EntityManager,
  ): Promise<CartItemEntity> {
    if (quantity <= 0) {
      throw new BadRequestException('Quantity must be greater than zero');
    }

    await this.catalogClientService.findById(productId);

    const existingItem = await this.cartRepository.findByUserAndProduct(
      userId,
      productId,
      manager,
    );

    if (existingItem) {
      existingItem.quantity += quantity;
      return this.cartRepository.save(existingItem, manager);
    }

    return this.cartRepository.create(
      {
        user: { id: userId } as UserEntity,
        productId,
        quantity,
      },
      manager,
    );
  }

  async updateItem(
    userId: string,
    productId: string,
    quantity: number,
    manager?: EntityManager,
  ): Promise<CartItemEntity> {
    if (quantity <= 0) {
      throw new BadRequestException('Quantity must be greater than zero');
    }

    await this.catalogClientService.findById(productId);

    const item = await this.cartRepository.findByUserAndProduct(
      userId,
      productId,
      manager,
    );

    if (!item) {
      throw new NotFoundException('Cart item not found');
    }

    item.quantity = quantity;
    return this.cartRepository.save(item, manager);
  }

  async removeItem(
    userId: string,
    productId: string,
    manager?: EntityManager,
  ): Promise<void> {
    const item = await this.cartRepository.findByUserAndProduct(
      userId,
      productId,
      manager,
    );

    if (!item) {
      throw new NotFoundException('Cart item not found');
    }

    await this.cartRepository.deleteByUserAndProduct(
      userId,
      productId,
      manager,
    );
  }
}
