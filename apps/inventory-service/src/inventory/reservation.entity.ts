import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('inventory_reservations')
export class ReservationEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    type: 'varchar',
    length: 120,
    unique: true,
    name: 'idempotency_key',
  })
  idempotencyKey: string;

  @Column({ type: 'jsonb' })
  items: Array<{ productId: string; quantity: number }>;

  @Column({ type: 'varchar', length: 32, default: 'RESERVED' })
  status: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
