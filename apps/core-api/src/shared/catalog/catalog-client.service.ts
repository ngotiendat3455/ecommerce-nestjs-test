import {
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { ProductResponse } from '@shopsphere/contracts';

export type CatalogProduct = ProductResponse;

interface CatalogGrpcService {
  findById(data: { id: string }): any;
  findByIds(data: { ids: string[] }): any;
}

@Injectable()
export class CatalogClientService implements OnModuleInit {
  private catalogService: CatalogGrpcService;

  constructor(
    @Inject('CATALOG_PACKAGE') private readonly client: ClientGrpc,
  ) {}

  onModuleInit() {
    this.catalogService =
      this.client.getService<CatalogGrpcService>('CatalogService');
  }

  async findById(id: string): Promise<CatalogProduct> {
    try {
      return await firstValueFrom(this.catalogService.findById({ id }));
    } catch {
      throw new NotFoundException(`Product not found: ${id}`);
    }
  }

  async findByIds(ids: string[]): Promise<CatalogProduct[]> {
    if (!ids.length) {
      return [];
    }

    const response = (await firstValueFrom(
      this.catalogService.findByIds({ ids }),
    )) as { products?: CatalogProduct[] } | undefined;

    return response?.products ?? [];
  }
}
