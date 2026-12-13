import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  createDomainEvent,
  EventPattern,
  InventoryConfirmedEvent,
  InventoryReleasedEvent,
  InventoryReservedEvent,
  ReservationStatus,
} from '@shopsphere/contracts';
import { getActiveTraceparent } from '@shopsphere/telemetry';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';

import { InventoryEntity } from './inventory.entity';
import {
  InventoryOutboxEntity,
  InventoryOutboxStatus,
} from './inventory-outbox.entity';
import { InventoryRepository } from './inventory.repository';
import { ReservationEntity } from './reservation.entity';
import { ReservationRepository } from './reservation.repository';
import { ReserveInventoryDto } from './dto/reserve-inventory.dto';

export interface OutboxEmitContext {
  emitOutboxEvent?: boolean;
  correlationId?: string;
  traceparent?: string;
}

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

  async reserve(dto: ReserveInventoryDto, ctx?: OutboxEmitContext) {
    // Sort items deterministically by productId ASC to prevent PostgreSQL deadlocks (40P01)
    const sortedItems = [...dto.items].sort((a, b) =>
      a.productId.localeCompare(b.productId),
    );

    return this.dataSource.transaction(async (manager) => {
      const reservationRepository = manager.getRepository(ReservationEntity);
      const inventoryRepository = manager.getRepository(InventoryEntity);
      const outboxRepository = manager.getRepository(InventoryOutboxEntity);

      // Idempotency check INSIDE transaction to prevent TOCTOU double-reservation race
      const existing = await reservationRepository
        .createQueryBuilder('reservation')
        .setLock('pessimistic_write')
        .where('reservation.idempotency_key = :key', {
          key: dto.idempotencyKey,
        })
        .getOne();

      if (existing) {
        return existing;
      }

      const reservation = reservationRepository.create({
        id: randomUUID(),
        idempotencyKey: dto.idempotencyKey,
        items: sortedItems,
        status: ReservationStatus.RESERVED,
      });

      for (const item of sortedItems) {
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

      const savedReservation = await reservationRepository.save(reservation);

      if (ctx?.emitOutboxEvent) {
        const reservedEvent: InventoryReservedEvent = createDomainEvent(
          'inventory-service',
          {
            reservationId: savedReservation.id,
            orderId: dto.idempotencyKey,
            items: sortedItems.map((item) => ({
              productId: item.productId,
              quantity: item.quantity,
            })),
            status: ReservationStatus.RESERVED as const,
          },
          {
            correlationId: ctx.correlationId ?? dto.idempotencyKey,
            traceparent: ctx.traceparent ?? getActiveTraceparent(),
          },
        );

        await outboxRepository.save(
          outboxRepository.create({
            aggregateType: 'INVENTORY',
            aggregateId: dto.idempotencyKey,
            eventType: EventPattern.INVENTORY_RESERVED,
            payload: reservedEvent,
            status: InventoryOutboxStatus.PENDING,
          }),
        );
      }

      return savedReservation;
    });
  }

  async confirm(
    orderId: string,
    ctx?: OutboxEmitContext,
  ): Promise<ReservationEntity | null> {
    return this.dataSource.transaction(async (manager) => {
      const reservationRepository = manager.getRepository(ReservationEntity);
      const inventoryRepository = manager.getRepository(InventoryEntity);
      const outboxRepository = manager.getRepository(InventoryOutboxEntity);

      // Lock reservation row inside tx to serialize concurrent confirm() vs release()
      const reservation = await reservationRepository
        .createQueryBuilder('reservation')
        .setLock('pessimistic_write')
        .where('reservation.idempotency_key = :orderId', { orderId })
        .getOne();

      if (!reservation) {
        return null;
      }

      if (reservation.status !== ReservationStatus.RESERVED) {
        return reservation;
      }

      const sortedItems = [...reservation.items].sort((a, b) =>
        a.productId.localeCompare(b.productId),
      );

      for (const item of sortedItems) {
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

      reservation.status = ReservationStatus.CONFIRMED;
      const savedReservation = await reservationRepository.save(reservation);

      if (ctx?.emitOutboxEvent) {
        const confirmedEvent: InventoryConfirmedEvent = createDomainEvent(
          'inventory-service',
          {
            orderId,
            reservationId: savedReservation.id,
            status: ReservationStatus.CONFIRMED as const,
          },
          {
            correlationId: ctx.correlationId ?? orderId,
            traceparent: ctx.traceparent ?? getActiveTraceparent(),
          },
        );

        await outboxRepository.save(
          outboxRepository.create({
            aggregateType: 'INVENTORY',
            aggregateId: orderId,
            eventType: EventPattern.INVENTORY_CONFIRMED,
            payload: confirmedEvent,
            status: InventoryOutboxStatus.PENDING,
          }),
        );
      }

      return savedReservation;
    });
  }

  async release(
    orderId: string,
    reason?: string,
    ctx?: OutboxEmitContext,
    targetStatus:
      | ReservationStatus.CANCELLED
      | ReservationStatus.EXPIRED = ReservationStatus.CANCELLED,
  ): Promise<ReservationEntity | null> {
    return this.dataSource.transaction(async (manager) => {
      const reservationRepository = manager.getRepository(ReservationEntity);
      const inventoryRepository = manager.getRepository(InventoryEntity);
      const outboxRepository = manager.getRepository(InventoryOutboxEntity);

      const reservation = await reservationRepository
        .createQueryBuilder('reservation')
        .setLock('pessimistic_write')
        .where('reservation.idempotency_key = :orderId', { orderId })
        .getOne();

      if (!reservation) {
        return null;
      }

      // Only release if currently RESERVED (never release CONFIRMED or already CANCELLED/EXPIRED)
      if (reservation.status !== ReservationStatus.RESERVED) {
        return reservation;
      }

      const sortedItems = [...reservation.items].sort((a, b) =>
        a.productId.localeCompare(b.productId),
      );

      for (const item of sortedItems) {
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

      reservation.status = targetStatus;
      const savedReservation = await reservationRepository.save(reservation);

      if (ctx?.emitOutboxEvent) {
        const releasedEvent: InventoryReleasedEvent = createDomainEvent(
          'inventory-service',
          {
            orderId,
            items: sortedItems,
            reason: reason ?? 'Inventory released',
            status: targetStatus,
          },
          {
            correlationId: ctx.correlationId ?? orderId,
            traceparent: ctx.traceparent ?? getActiveTraceparent(),
          },
        );

        await outboxRepository.save(
          outboxRepository.create({
            aggregateType: 'INVENTORY',
            aggregateId: orderId,
            eventType: EventPattern.INVENTORY_RELEASED,
            payload: releasedEvent,
            status: InventoryOutboxStatus.PENDING,
          }),
        );
      }

      return savedReservation;
    });
  }

  async enqueueOutboxEvent(
    aggregateId: string,
    eventType: EventPattern,
    payload: Record<string, any>,
  ): Promise<void> {
    const outboxRepo = this.dataSource.getRepository(InventoryOutboxEntity);
    await outboxRepo.save(
      outboxRepo.create({
        aggregateType: 'INVENTORY',
        aggregateId,
        eventType,
        payload,
        status: InventoryOutboxStatus.PENDING,
      }),
    );
  }
}
