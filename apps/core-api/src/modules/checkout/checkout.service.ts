import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { DataSource, EntityManager } from 'typeorm';

import { CartService } from '../cart/cart.service';
import { CatalogClientService } from '../../shared/catalog/catalog-client.service';
import { OrdersService } from '../orders/orders.service';
import { OutboxEntity, OutboxStatus } from '../orders/outbox.entity';
import { OutboxPublisherService } from '../orders/outbox-publisher.service';
import { PaymentsService } from '../payments/payments.service';

import {
  CheckoutResponse,
  createDomainEvent,
  EventPattern,
  OrderCreatedEvent,
  OrderStatus,
  PaymentStatus,
  ReservationStatus,
} from '@shopsphere/contracts';
import { getActiveTraceparent } from '@shopsphere/telemetry';

@Injectable()
export class CheckoutService {
  private readonly logger = new Logger(CheckoutService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly cartService: CartService,
    private readonly catalogClient: CatalogClientService,
    private readonly ordersService: OrdersService,
    private readonly paymentsService: PaymentsService,
    private readonly outboxPublisher: OutboxPublisherService,
    @Inject('INVENTORY_SERVICE')
    private readonly inventoryClientProxy: ClientProxy,
  ) {}

  async checkout(userId: string): Promise<CheckoutResponse> {
    // 1. Pre-flight reads & remote gRPC call OUTSIDE the DB transaction
    // Prevents holding a PostgreSQL connection while waiting on network I/O (Connection Pool Starvation).
    const initialCartItems = await this.cartService.getCart(userId);
    if (!initialCartItems.length) {
      throw new BadRequestException('Cart is empty');
    }

    const productIds = initialCartItems.map((item) => item.productId);
    const products = await this.catalogClient.findByIds(productIds);
    const productMap = new Map(
      products.map((product) => [product.id, product]),
    );

    for (const item of initialCartItems) {
      const product = productMap.get(item.productId);
      if (!product) {
        throw new NotFoundException(`Product not found: ${item.productId}`);
      }
      if (!product.active) {
        throw new ConflictException(`Product is inactive: ${item.productId}`);
      }
    }

    // 2. Short, local-only ACID transaction (orders + payments + clear cart + outbox)
    const response = await this.dataSource.transaction(
      async (manager: EntityManager) => {
        const cartItems = await this.cartService.getCart(userId, manager);

        if (!cartItems.length) {
          throw new BadRequestException('Cart is empty');
        }

        for (const item of cartItems) {
          const product = productMap.get(item.productId);
          if (!product) {
            throw new ConflictException(
              `Cart changed during checkout; please retry (${item.productId})`,
            );
          }
          if (!product.active) {
            throw new ConflictException(
              `Product is inactive: ${item.productId}`,
            );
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

        const payment = await this.paymentsService.createPendingPayment(
          order.id,
          totalAmount.toFixed(2),
          manager,
        );

        await this.cartService.clearCart(userId, manager);

        // TRANSACTIONAL OUTBOX PATTERN:
        // Lưu sự kiện trực tiếp vào bảng outbox_events cùng ACID transaction với bảng orders.
        // Triệt tiêu hoàn toàn rủi ro Dual-Write (Ghi DB thành công nhưng emit event thất bại).
        const orderCreatedAt =
          order.createdAt instanceof Date
            ? order.createdAt.toISOString()
            : new Date().toISOString();

        const orderCreatedPayload: OrderCreatedEvent = createDomainEvent(
          'core-api',
          {
            orderId: order.id,
            userId,
            totalAmount: order.totalAmount,
            items: order.items.map((item) => ({
              productId: item.productId,
              productName: item.productName,
              unitPrice: item.unitPrice,
              quantity: item.quantity,
            })),
            createdAt: orderCreatedAt,
          },
          {
            correlationId: order.id,
            traceparent: getActiveTraceparent(),
          },
        );

        const outboxRecord = manager.create(OutboxEntity, {
          aggregateType: 'ORDER',
          aggregateId: order.id,
          eventType: EventPattern.ORDER_CREATED,
          payload: orderCreatedPayload,
          status: OutboxStatus.PENDING,
        });

        await manager.save(outboxRecord);

        this.logger.log(
          `[Transactional Outbox] Stored event ${EventPattern.ORDER_CREATED} for order ${order.id} in Outbox table`,
        );

        const reservation = {
          id: order.id,
          idempotencyKey: order.id,
          items: cartItems.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
          status: ReservationStatus.PENDING,
        };

        return {
          order: {
            id: order.id,
            userId,
            status: order.status as OrderStatus,
            totalAmount: order.totalAmount,
            items: order.items.map((item) => ({
              id: item.id,
              productId: item.productId,
              productName: item.productName,
              unitPrice: item.unitPrice,
              quantity: item.quantity,
            })),
            createdAt: orderCreatedAt,
          },
          payment: {
            id: payment.id,
            orderId: order.id,
            amount: payment.amount,
            status: payment.status as PaymentStatus,
            provider: payment.provider,
            providerTransactionId: payment.providerTransactionId ?? null,
            createdAt:
              payment.createdAt instanceof Date
                ? payment.createdAt.toISOString()
                : new Date().toISOString(),
          },
          reservation,
        };
      },
    );

    // 3. Kích hoạt worker xử lý ngay lập tức CHỈ SAU KHI DB transaction đã COMMIT
    setTimeout(() => {
      this.outboxPublisher.publishPendingEvents().catch((err) => {
        this.logger.warn(`Failed immediate outbox publish: ${err.message}`);
      });
    }, 0);

    return response;
  }
}
