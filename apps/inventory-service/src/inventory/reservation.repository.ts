import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { ReservationEntity } from './reservation.entity';

@Injectable()
export class ReservationRepository {
  constructor(
    @InjectRepository(ReservationEntity)
    private readonly repository: Repository<ReservationEntity>,
  ) {}

  findByIdempotencyKey(idempotencyKey: string) {
    return this.repository.findOne({ where: { idempotencyKey } });
  }

  create(data: Partial<ReservationEntity>) {
    return this.repository.create(data);
  }

  save(reservation: ReservationEntity) {
    return this.repository.save(reservation);
  }
}
