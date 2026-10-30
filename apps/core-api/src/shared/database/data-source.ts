import 'reflect-metadata';
import { config } from 'dotenv';
import { resolve } from 'node:path';
import { DataSource } from 'typeorm';

import { CartItemEntity } from '../../modules/cart/cart-item.entity';
import { OrderItemEntity } from '../../modules/orders/order-item.entity';
import { OrderEntity } from '../../modules/orders/order.entity';
import { OutboxEntity } from '../../modules/orders/outbox.entity';
import { PaymentEntity } from '../../modules/payments/payment.entity';
import { UserEntity } from '../../modules/users/user.entity';

config({ path: resolve(__dirname, '../../../../../.env') });

export default new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT ?? 5432),
  username: process.env.DB_USERNAME,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  entities: [
    UserEntity,
    CartItemEntity,
    OrderEntity,
    OrderItemEntity,
    PaymentEntity,
    OutboxEntity,
  ],
  migrations: [__dirname + '/migrations/*{.ts,.js}'],
  synchronize: false,
});
