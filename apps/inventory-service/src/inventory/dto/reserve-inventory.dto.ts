import {
  IsInt,
  IsNotEmpty,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import type {
  ReservationItem,
  ReserveInventoryRequest,
} from '@shopsphere/contracts';

export class ReservationItemDto implements ReservationItem {
  @IsUUID()
  productId: string;

  @IsInt()
  @Min(1)
  quantity: number;
}

export class ReserveInventoryDto implements ReserveInventoryRequest {
  @IsString()
  @IsNotEmpty()
  idempotencyKey: string;

  @ValidateNested({ each: true })
  @Type(() => ReservationItemDto)
  items: ReservationItemDto[];
}
