import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Response } from 'express';

import {
  AddCartItemDto,
  CreateProductDto,
  LoginDto,
  PaymentSuccessDto,
  RegisterDto,
  UpdateCartItemDto,
  UpdateProductDto,
} from './dto/gateway.dto';
import { GatewayService, ProxyResult } from './gateway.service';

@Controller('api')
export class GatewayController {
  constructor(private readonly gatewayService: GatewayService) {}

  @ApiTags('Health')
  @ApiOperation({ summary: 'Basic gateway health check' })
  @ApiResponse({ status: 200, description: 'Gateway is up' })
  @SkipThrottle()
  @Get('health')
  health() {
    return { status: 'ok', service: 'api-gateway' };
  }

  @ApiTags('Health')
  @ApiOperation({ summary: 'Kubernetes Liveness probe (process-only)' })
  @ApiResponse({ status: 200, description: 'Process is alive' })
  @SkipThrottle()
  @Get('health/live')
  healthLive() {
    return {
      status: 'ok',
      service: 'api-gateway',
      uptimeSeconds: Math.round(process.uptime()),
    };
  }

  @ApiTags('Health')
  @ApiOperation({ summary: 'Kubernetes Readiness probe' })
  @ApiResponse({ status: 200, description: 'Gateway is ready to accept traffic' })
  @SkipThrottle()
  @Get('health/ready')
  healthReady() {
    return {
      status: 'ok',
      service: 'api-gateway',
      heapUsedMb: Math.round(process.memoryUsage().heapUsed / (1024 * 1024)),
      timestamp: new Date().toISOString(),
    };
  }

  @ApiTags('Auth')
  @ApiOperation({ summary: 'Register a new user account' })
  @ApiResponse({ status: 201, description: 'User registered and JWT issued' })
  @ApiResponse({ status: 400, description: 'Validation error' })
  @ApiResponse({ status: 429, description: 'Rate limit exceeded' })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('auth/register')
  register(
    @Body() body: RegisterDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.proxy(
      response,
      this.gatewayService.forward('core', 'POST', '/auth/register', body),
    );
  }

  @ApiTags('Auth')
  @ApiOperation({ summary: 'Authenticate user and obtain JWT access token' })
  @ApiResponse({ status: 200, description: 'Login succeeded' })
  @ApiResponse({ status: 401, description: 'Invalid credentials' })
  @ApiResponse({ status: 429, description: 'Rate limit exceeded' })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('auth/login')
  login(
    @Body() body: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.proxy(
      response,
      this.gatewayService.forward('core', 'POST', '/auth/login', body),
    );
  }

  @ApiTags('Catalog')
  @ApiOperation({ summary: 'List all catalog products' })
  @ApiResponse({ status: 200, description: 'List of products' })
  @Get('products')
  products(@Res({ passthrough: true }) response: Response) {
    return this.proxy(
      response,
      this.gatewayService.forward('catalog', 'GET', '/products'),
    );
  }

  @ApiTags('Catalog')
  @ApiOperation({ summary: 'Create a new product in catalog' })
  @ApiResponse({ status: 201, description: 'Product created' })
  @ApiResponse({ status: 400, description: 'Validation error' })
  @Post('products')
  createProduct(
    @Body() body: CreateProductDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.proxy(
      response,
      this.gatewayService.forward('catalog', 'POST', '/products', body),
    );
  }

  @ApiTags('Catalog')
  @ApiOperation({ summary: 'Get product detail by UUID' })
  @ApiResponse({ status: 200, description: 'Product detail' })
  @ApiResponse({ status: 404, description: 'Product not found' })
  @Get('products/:id')
  product(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.proxy(
      response,
      this.gatewayService.forward('catalog', 'GET', `/products/${id}`),
    );
  }

  @ApiTags('Catalog')
  @ApiOperation({ summary: 'Update product fields by UUID' })
  @ApiResponse({ status: 200, description: 'Product updated' })
  @Patch('products/:id')
  updateProduct(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateProductDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.proxy(
      response,
      this.gatewayService.forward('catalog', 'PATCH', `/products/${id}`, body),
    );
  }

  @ApiTags('Cart')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current user shopping cart' })
  @ApiResponse({ status: 200, description: 'Cart items' })
  @Get('cart')
  cart(
    @Headers('authorization') authorization: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.proxy(
      response,
      this.gatewayService.forward(
        'core',
        'GET',
        '/cart',
        undefined,
        authorization,
      ),
    );
  }

  @ApiTags('Cart')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Add item to shopping cart' })
  @ApiResponse({ status: 201, description: 'Item added to cart' })
  @Post('cart/items')
  addCartItem(
    @Body() body: AddCartItemDto,
    @Headers('authorization') authorization: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.proxy(
      response,
      this.gatewayService.forward(
        'core',
        'POST',
        '/cart/items',
        body,
        authorization,
      ),
    );
  }

  @ApiTags('Cart')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update cart item quantity' })
  @ApiResponse({ status: 200, description: 'Cart item updated' })
  @Patch('cart/items/:productId')
  updateCartItem(
    @Param('productId', new ParseUUIDPipe()) productId: string,
    @Body() body: UpdateCartItemDto,
    @Headers('authorization') authorization: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.proxy(
      response,
      this.gatewayService.forward(
        'core',
        'PATCH',
        `/cart/items/${productId}`,
        body,
        authorization,
      ),
    );
  }

  @ApiTags('Cart')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Remove an item from shopping cart' })
  @ApiResponse({ status: 200, description: 'Cart item removed' })
  @Delete('cart/items/:productId')
  removeCartItem(
    @Param('productId', new ParseUUIDPipe()) productId: string,
    @Headers('authorization') authorization: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.proxy(
      response,
      this.gatewayService.forward(
        'core',
        'DELETE',
        `/cart/items/${productId}`,
        undefined,
        authorization,
      ),
    );
  }

  @ApiTags('Checkout & Orders')
  @ApiBearerAuth()
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'Unique key to prevent duplicate checkout submissions',
  })
  @ApiOperation({
    summary:
      'Checkout cart and initiate asynchronous Order-Inventory Saga (with 5-min unpaid TTL)',
  })
  @ApiResponse({ status: 201, description: 'Order created (PENDING_INVENTORY)' })
  @ApiResponse({ status: 409, description: 'Duplicate Idempotency-Key in flight' })
  @Post('checkout')
  checkout(
    @Headers('authorization') authorization: string,
    @Headers('idempotency-key') idempotencyKey: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.proxy(
      response,
      this.gatewayService.forward(
        'core',
        'POST',
        '/checkout',
        undefined,
        authorization,
        idempotencyKey,
      ),
    );
  }

  @ApiTags('Checkout & Orders')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List orders of the authenticated user' })
  @ApiResponse({ status: 200, description: 'List of orders' })
  @Get('orders')
  orders(
    @Headers('authorization') authorization: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.proxy(
      response,
      this.gatewayService.forward(
        'core',
        'GET',
        '/orders',
        undefined,
        authorization,
      ),
    );
  }

  @ApiTags('Checkout & Orders')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get order details by UUID' })
  @ApiResponse({ status: 200, description: 'Order detail' })
  @ApiResponse({ status: 404, description: 'Order not found' })
  @Get('orders/:id')
  order(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Headers('authorization') authorization: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.proxy(
      response,
      this.gatewayService.forward(
        'core',
        'GET',
        `/orders/${id}`,
        undefined,
        authorization,
      ),
    );
  }

  @ApiTags('Payments')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Mark payment as SUCCESS (commits inventory via Saga)',
  })
  @ApiResponse({ status: 200, description: 'Payment marked SUCCESS, order PAID' })
  @ApiResponse({
    status: 409,
    description: 'Order is not in AWAITING_PAYMENT status (e.g. expired/cancelled)',
  })
  @Post('payments/:paymentId/success')
  paymentSuccess(
    @Param('paymentId', new ParseUUIDPipe()) paymentId: string,
    @Body() body: PaymentSuccessDto,
    @Headers('authorization') authorization: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.proxy(
      response,
      this.gatewayService.forward(
        'core',
        'POST',
        `/payments/${paymentId}/success`,
        body,
        authorization,
      ),
    );
  }

  @ApiTags('Payments')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Mark payment as FAILED (releases reserved inventory via Saga)',
  })
  @ApiResponse({
    status: 200,
    description: 'Payment marked FAILED, compensating inventory release queued',
  })
  @Post('payments/:paymentId/fail')
  paymentFail(
    @Param('paymentId', new ParseUUIDPipe()) paymentId: string,
    @Headers('authorization') authorization: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.proxy(
      response,
      this.gatewayService.forward(
        'core',
        'POST',
        `/payments/${paymentId}/fail`,
        undefined,
        authorization,
      ),
    );
  }

  private async proxy(
    response: Response,
    request: Promise<ProxyResult>,
  ): Promise<unknown> {
    const result = await request;
    response.status(result.status);
    return result.body;
  }
}
