import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { CartService } from '../cart/cart.service';
import { CatalogClientService } from '../../shared/catalog/catalog-client.service';
import { InventoryClientService } from '../../shared/inventory/inventory-client.service';
import { OrdersService } from '../orders/orders.service';
import { PaymentsService } from '../payments/payments.service';

import { CheckoutResponse } from '@shopsphere/contracts';

@Injectable()
export class CheckoutService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly cartService: CartService,
    private readonly catalogClient: CatalogClientService,
    private readonly inventoryClient: InventoryClientService,
    private readonly ordersService: OrdersService,
    private readonly paymentsService: PaymentsService,
  ) {}

  async checkout(userId: string): Promise<CheckoutResponse> {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const cartItems = await this.cartService.getCart(userId, manager);

      if (!cartItems.length) {
        throw new BadRequestException('Cart is empty');
      }

      const productIds = cartItems.map((item) => item.productId);
      const products = await this.catalogClient.findByIds(productIds);
      const productMap = new Map(
        products.map((product) => [product.id, product]),
      );

      for (const item of cartItems) {
        const product = productMap.get(item.productId);

        if (!product) {
          throw new NotFoundException(`Product not found: ${item.productId}`);
        }

        if (!product.active) {
          throw new ConflictException(`Product is inactive: ${item.productId}`);
        }
      }

      const totalAmount = cartItems.reduce((total, item) => {
        const product = productMap.get(item.productId);
        if (!product) {
          return total;
        }

        return total + Number(product.price) * item.quantity;
      }, 0);

      const order = await this.ordersService.createOrder(
        userId,
        totalAmount.toFixed(2),
        cartItems.map((item) => ({
          productId: item.productId,
          productName: productMap.get(item.productId)!.name,
          unitPrice: String(productMap.get(item.productId)!.price),
          quantity: item.quantity,
        })),
        manager,
      );

      const reservation = await this.inventoryClient.reserve(
        cartItems.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
        })),
        order.id,
      );

      const payment = await this.paymentsService.createPendingPayment(
        order.id,
        totalAmount.toFixed(2),
        manager,
      );

      await this.cartService.clearCart(userId, manager);

      return {
        order,
        payment,
        reservation,
      };
    });
  }
}
