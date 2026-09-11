import 'reflect-metadata';
import 'dotenv/config';
import { DataSource } from 'typeorm';

import { ProductEntity } from '../catalog/product.entity';

export default new DataSource({
  type: 'postgres',
  host: process.env.CATALOG_DB_HOST,
  port: Number(process.env.CATALOG_DB_PORT ?? 5432),
  username: process.env.CATALOG_DB_USERNAME,
  password: process.env.CATALOG_DB_PASSWORD,
  database: process.env.CATALOG_DB_NAME,
  entities: [ProductEntity],
  migrations: [__dirname + '/migrations/*{.ts,.js}'],
  synchronize: false,
});
