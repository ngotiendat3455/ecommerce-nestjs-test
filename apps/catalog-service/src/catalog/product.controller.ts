import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';

import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductService } from './product.service';
import { ProductEntity } from './product.entity';

@Controller('products')
export class ProductController {
  constructor(private readonly productService: ProductService) {}

  @Get()
  async findAll(): Promise<ProductEntity[]> {
    return this.productService.findAll();
  }

  @GrpcMethod('CatalogService', 'FindById')
  async findByIdGrpc(data: { id: string }): Promise<ProductEntity> {
    return this.productService.findById(data.id);
  }

  @Get(':id')
  async findById(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<ProductEntity> {
    return this.productService.findById(id);
  }

  @GrpcMethod('CatalogService', 'FindByIds')
  async findByIdsGrpc(data: { ids: string[] }): Promise<{ products: ProductEntity[] }> {
    return {
      products: await this.productService.findByIds(data.ids),
    };
  }

  @Post()
  async create(@Body() dto: CreateProductDto): Promise<ProductEntity> {
    return this.productService.create({
      ...dto,
      price: dto.price.toString(),
    });
  }

  @Patch(':id')
  async update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateProductDto,
  ): Promise<ProductEntity> {
    const payload: Partial<ProductEntity> = {
      name: dto.name,
      description: dto.description,
      active: dto.active,
    };

    if (dto.price !== undefined) {
      payload.price = dto.price.toString();
    }

    return this.productService.update(id, payload);
  }
}
