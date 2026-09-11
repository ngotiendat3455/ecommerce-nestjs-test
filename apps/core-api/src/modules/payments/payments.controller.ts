import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';

import { CurrentUser } from '../../shared/auth/current-user.decorator';
import { JwtAuthGuard } from '../../shared/auth/jwt-auth.guard';
import { PaymentsService } from './payments.service';

@UseGuards(JwtAuthGuard)
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post(':paymentId/success')
  async markSuccess(
    @CurrentUser() user: { id: string },
    @Param('paymentId') paymentId: string,
    @Body('providerTransactionId') providerTransactionId?: string,
  ) {
    return this.paymentsService.markSuccess(
      user.id,
      paymentId,
      providerTransactionId,
    );
  }

  @Post(':paymentId/fail')
  async markFailed(
    @CurrentUser() user: { id: string },
    @Param('paymentId') paymentId: string,
  ) {
    return this.paymentsService.markFailed(user.id, paymentId);
  }
}
