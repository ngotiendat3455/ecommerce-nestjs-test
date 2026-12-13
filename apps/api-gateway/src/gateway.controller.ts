import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Res,
  Delete,
} from '@nestjs/common';
import { SkipThrottle, Throttle } from '@nestjs/throttler';

import { GatewayService, ProxyResult } from './gateway.service';
import type {
  RegisterRequest,
  LoginRequest,
  CreateProductRequest,
  UpdateProductRequest,
  AddCartItemRequest,
  UpdateCartItemRequest,
  PaymentSuccessRequest,
} from '@shopsphere/contracts';

@Controller('api')
export class GatewayController {
  constructor(private readonly gatewayService: GatewayService) {}

  @SkipThrottle()
  @Get('health')
  health() {
    return { status: 'ok', service: 'api-gateway' };
  }

  @SkipThrottle()
  @Get('health/live')
  healthLive() {
    return {
      status: 'ok',
      service: 'api-gateway',
      uptimeSeconds: Math.round(process.uptime()),
    };
  }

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

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('auth/register')
  register(@Body() body: RegisterRequest, @Res() response: any) {
    return this.proxy(
      response,
      this.gatewayService.forward('core', 'POST', '/auth/register', body),
    );
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('auth/login')
  login(@Body() body: LoginRequest, @Res() response: any) {
    return this.proxy(
      response,
      this.gatewayService.forward('core', 'POST', '/auth/login', body),
    );
  }

  @Get('products')
  products(@Res() response: any) {
    return this.proxy(
      response,
      this.gatewayService.forward('catalog', 'GET', '/products'),
    );
  }

  @Post('products')
  createProduct(@Body() body: CreateProductRequest, @Res() response: any) {
    return this.proxy(
      response,
      this.gatewayService.forward('catalog', 'POST', '/products', body),
    );
  }

  @Get('products/:id')
  product(@Param('id') id: string, @Res() response: any) {
    return this.proxy(
      response,
      this.gatewayService.forward('catalog', 'GET', `/products/${id}`),
    );
  }

  @Patch('products/:id')
  updateProduct(
    @Param('id') id: string,
    @Body() body: UpdateProductRequest,
    @Res() response: any,
  ) {
    return this.proxy(
      response,
      this.gatewayService.forward('catalog', 'PATCH', `/products/${id}`, body),
    );
  }

  @Get('cart')
  cart(@Headers('authorization') authorization: string, @Res() response: any) {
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

  @Post('cart/items')
  addCartItem(
    @Body() body: AddCartItemRequest,
    @Headers('authorization') authorization: string,
    @Res() response: any,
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

  @Patch('cart/items/:productId')
  updateCartItem(
    @Param('productId') productId: string,
    @Body() body: UpdateCartItemRequest,
    @Headers('authorization') authorization: string,
    @Res() response: any,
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

  @Delete('cart/items/:productId')
  removeCartItem(
    @Param('productId') productId: string,
    @Headers('authorization') authorization: string,
    @Res() response: any,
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

  @Post('checkout')
  checkout(
    @Headers('authorization') authorization: string,
    @Res() response: any,
  ) {
    console.log('>>>>>>>>>>>>> Authorization header:', authorization); // Log the authorization header
    return this.proxy(
      response,
      this.gatewayService.forward(
        'core',
        'POST',
        '/checkout',
        undefined,
        authorization,
      ),
    );
  }

  @Get('orders')
  orders(
    @Headers('authorization') authorization: string,
    @Res() response: any,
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

  @Get('orders/:id')
  order(
    @Param('id') id: string,
    @Headers('authorization') authorization: string,
    @Res() response: any,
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

  @Post('payments/:paymentId/success')
  paymentSuccess(
    @Param('paymentId') paymentId: string,
    @Body() body: PaymentSuccessRequest,
    @Headers('authorization') authorization: string,
    @Res() response: any,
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

  @Post('payments/:paymentId/fail')
  paymentFail(
    @Param('paymentId') paymentId: string,
    @Headers('authorization') authorization: string,
    @Res() response: any,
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

  private async proxy(response: any, request: Promise<ProxyResult>) {
    const result = await request;
    return response.status(result.status).send(result.body);
  }
}
