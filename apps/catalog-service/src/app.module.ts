import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { resolve } from 'node:path';

import { CatalogModule } from './catalog/catalog.module';
import { RedisModule } from './redis/redis.module';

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
        host: config.get<string>('CATALOG_DB_HOST'),
        port: Number(config.get<string>('CATALOG_DB_PORT', '5432')),
        username: config.get<string>('CATALOG_DB_USERNAME'),
        password: config.get<string>('CATALOG_DB_PASSWORD'),
        database: config.get<string>('CATALOG_DB_NAME'),
        autoLoadEntities: true,
        migrations: [__dirname + '/database/migrations/*{.ts,.js}'],
        synchronize: false,
      }),
    }),

    RedisModule,
    CatalogModule,
  ],
})
export class AppModule {}
