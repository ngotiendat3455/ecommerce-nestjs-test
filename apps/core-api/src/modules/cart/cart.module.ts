import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CartController } from './cart.controller';
import { CartItemEntity } from './cart-item.entity';
import { CartRepository } from './cart.repository';
import { CartService } from './cart.service';
import { CatalogClientModule } from 'src/shared/catalog/catalog-client.module';

@Module({
  imports: [TypeOrmModule.forFeature([CartItemEntity]), CatalogClientModule],
  controllers: [CartController],
  providers: [CartService, CartRepository],
  exports: [CartService],
})
export class CartModule {}
