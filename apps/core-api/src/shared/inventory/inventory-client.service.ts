import {
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import {
  ReservationItem,
  ReserveInventoryRequest,
  ReserveInventoryResponse,
} from '@shopsphere/contracts';

export type InventoryReservation = ReserveInventoryResponse;

interface InventoryGrpcService {
  reserve(data: {
    idempotencyKey: string;
    items: ReservationItem[];
  }): any;
}

@Injectable()
export class InventoryClientService implements OnModuleInit {
  private inventoryService: InventoryGrpcService;

  constructor(
    @Inject('INVENTORY_PACKAGE') private readonly client: ClientGrpc,
  ) {}

  onModuleInit() {
    this.inventoryService =
      this.client.getService<InventoryGrpcService>('InventoryService');
  }

  async reserve(
    items: ReservationItem[],
    idempotencyKey: string,
  ): Promise<InventoryReservation> {
    try {
      return await firstValueFrom(
        this.inventoryService.reserve({ items, idempotencyKey }),
      );
    } catch (error) {
      if (typeof error === 'object' && error !== null) {
        const grpcError = error as {
          code?: number;
          details?: string;
          message?: string;
          status?: number;
        };

        const status = grpcError.code ?? grpcError.status;
        const downstreamMessage = grpcError.details ?? grpcError.message;

        if (
          status === 9 ||
          status === 409 ||
          downstreamMessage?.includes('Insufficient inventory')
        ) {
          throw new ConflictException(
            downstreamMessage ?? 'Insufficient inventory',
          );
        }

        if (error instanceof HttpException) {
          throw error;
        }

        if (status && downstreamMessage) {
          throw new HttpException(downstreamMessage, status);
        }
      }

      throw new ServiceUnavailableException('Inventory service unavailable');
    }
  }
}
