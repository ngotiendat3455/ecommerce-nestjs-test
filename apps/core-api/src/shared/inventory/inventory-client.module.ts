import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';

import { InventoryClientService } from './inventory-client.service';

@Module({
  imports: [HttpModule],
  providers: [InventoryClientService],
  exports: [InventoryClientService],
})
export class InventoryClientModule {}
