import {
  ConflictException,
  HttpException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { AxiosError } from 'axios';
import { firstValueFrom } from 'rxjs';

export interface InventoryReservation {
  id: string;
  idempotencyKey: string;
  items: Array<{ productId: string; quantity: number }>;
  status: string;
}

@Injectable()
export class InventoryClientService {
  private readonly inventoryUrl: string;

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
  ) {
    this.inventoryUrl = this.configService.get<string>(
      'INVENTORY_SERVICE_URL',
      'http://localhost:3002',
    );
  }

  async reserve(
    items: Array<{ productId: string; quantity: number }>,
    idempotencyKey: string,
  ): Promise<InventoryReservation> {
    try {
      const response = await firstValueFrom(
        this.httpService.post<InventoryReservation>(
          `${this.inventoryUrl}/inventory/reservations`,
          { items, idempotencyKey },
          { timeout: 3000 },
        ),
      );

      return response.data;
    } catch (error) {
      const axiosError = error as AxiosError<{ message?: string | string[] }>;
      const status = axiosError.response?.status;
      const downstreamMessage = axiosError.response?.data?.message;

      if (status === 409) {
        throw new ConflictException(
          downstreamMessage ?? 'Insufficient inventory',
        );
      }

      if (error instanceof HttpException) {
        throw error;
      }

      if (status && downstreamMessage) {
        const message = Array.isArray(downstreamMessage)
          ? downstreamMessage.join(', ')
          : downstreamMessage;

        throw new HttpException(message, status);
      }

      throw new ServiceUnavailableException('Inventory service unavailable');
    }
  }
}
