import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { INVENTORY_PROTO_PATH } from '@shopsphere/contracts';

import { InventoryClientService } from './inventory-client.service';

@Module({
  imports: [
    ClientsModule.registerAsync([
      {
        name: 'INVENTORY_PACKAGE',
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory: (configService: ConfigService) => ({
          transport: Transport.GRPC,
          options: {
            url: configService.get<string>(
              'INVENTORY_GRPC_URL',
              'localhost:50052',
            ),
            package: 'inventory',
            protoPath: INVENTORY_PROTO_PATH,
          },
        }),
      },
    ]),
  ],
  providers: [InventoryClientService],
  exports: [InventoryClientService],
})
export class InventoryClientModule {}
