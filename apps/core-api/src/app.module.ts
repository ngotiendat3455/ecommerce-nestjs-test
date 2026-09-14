import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { resolve } from 'node:path';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './modules/auth/auth.module';
import { CartModule } from './modules/cart/cart.module';
import { CheckoutModule } from './modules/checkout/checkout.module';
import { UsersModule } from './modules/users/users.module';
import { OrdersModule } from './modules/orders/orders.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { DatabaseModule } from './shared/database/database.module';
import { CatalogClientModule } from './shared/catalog/catalog-client.module';
import { InventoryClientModule } from './shared/inventory/inventory-client.module';
import { MessagingModule } from './shared/messaging/messaging.module';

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
    DatabaseModule,
    MessagingModule,
    CatalogClientModule,
    InventoryClientModule,
    UsersModule,
    AuthModule,
    CartModule,
    CheckoutModule,
    OrdersModule,
    PaymentsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
