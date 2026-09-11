import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';

import { CurrentUser } from '../../shared/auth/current-user.decorator';
import { JwtAuthGuard } from '../../shared/auth/jwt-auth.guard';
import { CartItemEntity } from './cart-item.entity';
import { AddCartItemDto } from './dto/add-cart-item.dto';
import { UpdateCartItemDto } from './dto/update-cart-item.dto';
import { CartService } from './cart.service';

@UseGuards(JwtAuthGuard)
@Controller('cart')
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Get()
  async getCart(
    @CurrentUser() user: { id: string },
  ): Promise<CartItemEntity[]> {
    return this.cartService.getCart(user.id);
  }

  @Post('items')
  async addItem(
    @CurrentUser() user: { id: string },
    @Body() dto: AddCartItemDto,
  ): Promise<CartItemEntity> {
    return this.cartService.addItem(user.id, dto.productId, dto.quantity);
  }

  @Patch('items/:productId')
  async updateItem(
    @CurrentUser() user: { id: string },
    @Param('productId') productId: string,
    @Body() dto: UpdateCartItemDto,
  ): Promise<CartItemEntity> {
    return this.cartService.updateItem(user.id, productId, dto.quantity);
  }

  @Delete('items/:productId')
  async removeItem(
    @CurrentUser() user: { id: string },
    @Param('productId') productId: string,
  ): Promise<void> {
    await this.cartService.removeItem(user.id, productId);
  }
}
