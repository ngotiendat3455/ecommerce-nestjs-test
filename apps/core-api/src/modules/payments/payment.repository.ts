import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { EntityManager, Repository } from 'typeorm';

import { PaymentEntity } from './payment.entity';

@Injectable()
export class PaymentRepository {
  constructor(
    @InjectRepository(PaymentEntity)
    private readonly repository: Repository<PaymentEntity>,
  ) {}

  async createPayment(
    orderId: string,
    amount: string,
    status: string,
    provider: string,
    manager?: EntityManager,
  ): Promise<PaymentEntity> {
    const repo = manager?.getRepository(PaymentEntity) ?? this.repository;
    const payment = repo.create({
      id: randomUUID(),
      order: { id: orderId },
      amount,
      status,
      provider,
    });

    return repo.save(payment);
  }

  async findByOrderId(
    orderId: string,
    manager?: EntityManager,
  ): Promise<PaymentEntity | null> {
    const repo = manager?.getRepository(PaymentEntity) ?? this.repository;

    return repo.findOne({
      where: { order: { id: orderId } },
      relations: { order: true },
    });
  }

  async findById(
    id: string,
    manager?: EntityManager,
  ): Promise<PaymentEntity | null> {
    const repo = manager?.getRepository(PaymentEntity) ?? this.repository;

    return repo.findOne({
      where: { id },
      relations: { order: { user: true } },
    });
  }

  async updateStatus(
    id: string,
    status: string,
    providerTransactionId?: string,
    manager?: EntityManager,
  ): Promise<PaymentEntity | null> {
    const repo = manager?.getRepository(PaymentEntity) ?? this.repository;
    const payment = await this.findById(id, manager);

    if (!payment) {
      return null;
    }

    payment.status = status;

    if (providerTransactionId) {
      payment.providerTransactionId = providerTransactionId;
    }

    return repo.save(payment);
  }
}
