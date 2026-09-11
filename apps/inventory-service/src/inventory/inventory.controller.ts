import {
  Body,
  Controller,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';

import { ReserveInventoryDto } from './dto/reserve-inventory.dto';
import { SetStockDto } from './dto/set-stock.dto';
import { InventoryService } from './inventory.service';

@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Post('reservations')
  reserve(@Body() dto: ReserveInventoryDto) {
    return this.inventoryService.reserve(dto);
  }

  @Put(':productId')
  setStock(
    @Param('productId', new ParseUUIDPipe()) productId: string,
    @Body() dto: SetStockDto,
  ) {
    return this.inventoryService.setStock({ ...dto, productId });
  }
}
