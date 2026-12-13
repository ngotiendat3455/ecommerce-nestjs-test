import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { resolve } from 'node:path';

import { HealthController } from './health.controller';
import { InventoryModule } from './inventory/inventory.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        resolve(__dirname, '../../../../.env'),
        resolve(__dirname, '../../../.env'),
        resolve(process.cwd(), '.env'),
      ],
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('INVENTORY_DB_HOST'),
        port: Number(config.get<string>('INVENTORY_DB_PORT', '5432')),
        username: config.get<string>('INVENTORY_DB_USERNAME'),
        password: config.get<string>('INVENTORY_DB_PASSWORD'),
        database: config.get<string>('INVENTORY_DB_NAME'),
        autoLoadEntities: true,
        migrations: [__dirname + '/database/migrations/*{.ts,.js}'],
        synchronize: false,
        extra: {
          max: Number(config.get('DB_POOL_MAX', '20')),
          min: Number(config.get('DB_POOL_MIN', '2')),
          idleTimeoutMillis: 30_000,
          connectionTimeoutMillis: 3_000,
          statement_timeout: Number(
            config.get('DB_STATEMENT_TIMEOUT_MS', '5000'),
          ),
        },
      }),
    }),
    InventoryModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
