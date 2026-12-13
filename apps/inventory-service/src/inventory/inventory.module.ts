import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { TypeOrmModule } from '@nestjs/typeorm';

import { InventoryController } from './inventory.controller';
import { InventoryEntity } from './inventory.entity';
import { InventoryOutboxEntity } from './inventory-outbox.entity';
import { InventoryOutboxPublisherService } from './inventory-outbox-publisher.service';
import { InventoryRepository } from './inventory.repository';
import { InventoryService } from './inventory.service';
import { ReservationEntity } from './reservation.entity';
import { ReservationRepository } from './reservation.repository';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      InventoryEntity,
      ReservationEntity,
      InventoryOutboxEntity,
    ]),
    ClientsModule.registerAsync([
      {
        name: 'CORE_SERVICE',
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory: (configService: ConfigService) => ({
          transport: Transport.KAFKA,
          options: {
            client: {
              brokers: [
                configService.get<string>(
                  'KAFKA_BROKER',
                  'localhost:19092',
                ),
              ],
            },
            consumer: {
              groupId: 'inventory-core-client-group',
            },
          },
        }),
      },
    ]),
  ],
  controllers: [InventoryController],
  providers: [
    InventoryService,
    InventoryRepository,
    ReservationRepository,
    InventoryOutboxPublisherService,
  ],
})
export class InventoryModule {}
