import 'reflect-metadata';
import { config } from 'dotenv';
import { DataSource } from 'typeorm';
import { resolve } from 'node:path';

import { InventoryEntity } from '../inventory/inventory.entity';
import { ReservationEntity } from '../inventory/reservation.entity';

config({ path: resolve(__dirname, '../../../../.env') });

export default new DataSource({
  type: 'postgres',
  host: process.env.INVENTORY_DB_HOST,
  port: Number(process.env.INVENTORY_DB_PORT ?? 5432),
  username: process.env.INVENTORY_DB_USERNAME,
  password: process.env.INVENTORY_DB_PASSWORD,
  database: process.env.INVENTORY_DB_NAME,
  entities: [InventoryEntity, ReservationEntity],
  migrations: [__dirname + '/migrations/*{.ts,.js}'],
  synchronize: false,
});
