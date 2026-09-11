import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { InventoryController } from './inventory.controller';
import { InventoryEntity } from './inventory.entity';
import { InventoryRepository } from './inventory.repository';
import { InventoryService } from './inventory.service';
import { ReservationEntity } from './reservation.entity';
import { ReservationRepository } from './reservation.repository';

@Module({
  imports: [TypeOrmModule.forFeature([InventoryEntity, ReservationEntity])],
  controllers: [InventoryController],
  providers: [InventoryService, InventoryRepository, ReservationRepository],
})
export class InventoryModule {}
