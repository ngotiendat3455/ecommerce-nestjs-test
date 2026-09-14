import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';

import { InventoryEntity } from './inventory.entity';
import { InventoryRepository } from './inventory.repository';
import { ReservationEntity } from './reservation.entity';
import { ReservationRepository } from './reservation.repository';
import { ReserveInventoryDto } from './dto/reserve-inventory.dto';

@Injectable()
export class InventoryService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly inventoryRepository: InventoryRepository,
    private readonly reservationRepository: ReservationRepository,
  ) {}

  async setStock(data: {
    productId: string;
    availableQuantity: number;
  }): Promise<InventoryEntity> {
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(InventoryEntity);
      const inventory = await repository
        .createQueryBuilder('inventory')
        .setLock('pessimistic_write')
        .where('inventory.product_id = :productId', {
          productId: data.productId,
        })
        .getOne();
      const updatedInventory = inventory ?? new InventoryEntity();

      updatedInventory.productId = data.productId;
      updatedInventory.availableQuantity = data.availableQuantity;

      return repository.save(updatedInventory);
    });
  }

  async reserve(dto: ReserveInventoryDto) {
    const existing = await this.reservationRepository.findByIdempotencyKey(
      dto.idempotencyKey,
    );

    if (existing) {
      return existing;
    }

    return this.dataSource.transaction(async (manager) => {
      const reservationRepository = manager.getRepository(ReservationEntity);
      const inventoryRepository = manager.getRepository(InventoryEntity);
      const reservation = reservationRepository.create({
        id: randomUUID(),
        idempotencyKey: dto.idempotencyKey,
        items: dto.items,
        status: 'RESERVED',
      });

      for (const item of dto.items) {
        const inventory = await inventoryRepository
          .createQueryBuilder('inventory')
          .setLock('pessimistic_write')
          .where('inventory.product_id = :productId', {
            productId: item.productId,
          })
          .getOne();

        if (!inventory) {
          throw new NotFoundException(
            `Inventory not found for product ${item.productId}`,
          );
        }

        if (inventory.availableQuantity < item.quantity) {
          throw new ConflictException(
            `Insufficient inventory for product ${item.productId}`,
          );
        }

        inventory.availableQuantity -= item.quantity;
        inventory.reservedQuantity += item.quantity;
        await inventoryRepository.save(inventory);
      }

      return reservationRepository.save(reservation);
    });
  }

  async confirm(orderId: string): Promise<ReservationEntity | null> {
    const reservation =
      await this.reservationRepository.findByIdempotencyKey(orderId);
    if (!reservation) {
      return null;
    }
    if (reservation.status !== 'RESERVED') {
      return reservation;
    }

    return this.dataSource.transaction(async (manager) => {
      const reservationRepository = manager.getRepository(ReservationEntity);
      const inventoryRepository = manager.getRepository(InventoryEntity);

      for (const item of reservation.items) {
        const inventory = await inventoryRepository
          .createQueryBuilder('inventory')
          .setLock('pessimistic_write')
          .where('inventory.product_id = :productId', {
            productId: item.productId,
          })
          .getOne();

        if (inventory) {
          inventory.reservedQuantity = Math.max(
            0,
            inventory.reservedQuantity - item.quantity,
          );
          await inventoryRepository.save(inventory);
        }
      }

      reservation.status = 'CONFIRMED';
      return reservationRepository.save(reservation);
    });
  }

  async release(
    orderId: string,
    reason?: string,
  ): Promise<ReservationEntity | null> {
    const reservation =
      await this.reservationRepository.findByIdempotencyKey(orderId);
    if (!reservation) {
      return null;
    }
    if (reservation.status === 'CANCELLED') {
      return reservation;
    }

    return this.dataSource.transaction(async (manager) => {
      const reservationRepository = manager.getRepository(ReservationEntity);
      const inventoryRepository = manager.getRepository(InventoryEntity);

      for (const item of reservation.items) {
        const inventory = await inventoryRepository
          .createQueryBuilder('inventory')
          .setLock('pessimistic_write')
          .where('inventory.product_id = :productId', {
            productId: item.productId,
          })
          .getOne();

        if (inventory) {
          inventory.availableQuantity += item.quantity;
          inventory.reservedQuantity = Math.max(
            0,
            inventory.reservedQuantity - item.quantity,
          );
          await inventoryRepository.save(inventory);
        }
      }

      reservation.status = 'CANCELLED';
      return reservationRepository.save(reservation);
    });
  }
}
