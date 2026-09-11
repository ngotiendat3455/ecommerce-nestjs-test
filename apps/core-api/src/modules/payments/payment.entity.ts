import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { OrderEntity } from '../orders/order.entity';

@Entity('payments')
export class PaymentEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => OrderEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order!: OrderEntity;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount!: string;

  @Column({ type: 'varchar', length: 32, default: 'PENDING' })
  status!: string;

  @Column({ type: 'varchar', length: 100, default: 'INTERNAL' })
  provider!: string;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
    name: 'provider_transaction_id',
  })
  providerTransactionId?: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
