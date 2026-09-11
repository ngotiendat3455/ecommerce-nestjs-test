import { Controller, Get, Param, UseGuards } from '@nestjs/common';

import { CurrentUser } from '../../shared/auth/current-user.decorator';
import { JwtAuthGuard } from '../../shared/auth/jwt-auth.guard';
import { OrdersService } from './orders.service';

@UseGuards(JwtAuthGuard)
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  async getOrders(@CurrentUser() user: { id: string }) {
    return this.ordersService.getOrders(user.id);
  }

  @Get(':id')
  async getOrder(@CurrentUser() user: { id: string }, @Param('id') id: string) {
    return this.ordersService.getOrder(user.id, id);
  }
}
