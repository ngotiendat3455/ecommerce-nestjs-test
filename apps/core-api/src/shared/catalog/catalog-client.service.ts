import {
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { ProductResponse } from '@shopsphere/contracts';
import { CircuitBreaker, CircuitBreakerOpenException } from '@shopsphere/telemetry';

export type CatalogProduct = ProductResponse;

interface CatalogGrpcService {
  findById(data: { id: string }): any;
  findByIds(data: { ids: string[] }): any;
}

@Injectable()
export class CatalogClientService implements OnModuleInit {
  private catalogService: CatalogGrpcService;
  private readonly breaker = new CircuitBreaker('catalog-grpc', {
    failureThreshold: 3,
    recoveryTimeout: 10000,
  });

  constructor(
    @Inject('CATALOG_PACKAGE') private readonly client: ClientGrpc,
  ) {}

  onModuleInit() {
    this.catalogService =
      this.client.getService<CatalogGrpcService>('CatalogService');
  }

  async findById(id: string): Promise<CatalogProduct> {
    try {
      return await this.breaker.execute(async () => {
        return await firstValueFrom(this.catalogService.findById({ id }));
      });
    } catch (err) {
      if (err instanceof CircuitBreakerOpenException) {
        throw new ServiceUnavailableException(
          'Catalog service is temporarily unavailable (Circuit Breaker OPEN)',
        );
      }
      throw new NotFoundException(`Product not found: ${id}`);
    }
  }

  async findByIds(ids: string[]): Promise<CatalogProduct[]> {
    if (!ids.length) {
      return [];
    }

    try {
      return await this.breaker.execute(async () => {
        const response = (await firstValueFrom(
          this.catalogService.findByIds({ ids }),
        )) as { products?: CatalogProduct[] } | undefined;

        return response?.products ?? [];
      });
    } catch (err) {
      if (err instanceof CircuitBreakerOpenException) {
        throw new ServiceUnavailableException(
          'Catalog service is temporarily unavailable (Circuit Breaker OPEN)',
        );
      }
      throw err;
    }
  }
}
