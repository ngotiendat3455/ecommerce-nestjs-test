import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],

      useFactory: (config: ConfigService) => ({
        type: 'postgres',

        host: config.get('DB_HOST'),
        port: Number(config.get('DB_PORT')),

        username: config.get('DB_USERNAME'),
        password: config.get('DB_PASSWORD'),

        database: config.get('DB_NAME'),

        autoLoadEntities: true,

        migrations: [__dirname + '/migrations/*{.ts,.js}'],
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
  ],
})
export class DatabaseModule {}
