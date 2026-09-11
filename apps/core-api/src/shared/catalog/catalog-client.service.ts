import { Injectable, NotFoundException } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';

export interface CatalogProduct {
  id: string;
  name: string;
  description?: string;
  price: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

@Injectable()
export class CatalogClientService {
  private readonly catalogUrl: string;

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
  ) {
    this.catalogUrl = this.configService.get<string>(
      'CATALOG_SERVICE_URL',
      'http://localhost:3001',
    );
  }

  async findById(id: string): Promise<CatalogProduct> {
    try {
      const response = await firstValueFrom(
        this.httpService.get<CatalogProduct>(
          `${this.catalogUrl}/products/${id}`,
        ),
      );

      return response.data;
    } catch {
      throw new NotFoundException('Product not found');
    }
  }

  async findByIds(ids: string[]): Promise<CatalogProduct[]> {
    const products = await Promise.all(ids.map((id) => this.findById(id)));

    return products;
  }
}
