import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { CATALOG_PROTO_PATH } from '@shopsphere/contracts';

import { CatalogClientService } from './catalog-client.service';

@Module({
  imports: [
    ClientsModule.registerAsync([
      {
        name: 'CATALOG_PACKAGE',
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory: (configService: ConfigService) => ({
          transport: Transport.GRPC,
          options: {
            url: configService.get<string>(
              'CATALOG_GRPC_URL',
              'localhost:50051',
            ),
            package: 'catalog',
            protoPath: CATALOG_PROTO_PATH,
          },
        }),
      },
    ]),
  ],
  providers: [CatalogClientService],
  exports: [CatalogClientService],
})
export class CatalogClientModule {}
