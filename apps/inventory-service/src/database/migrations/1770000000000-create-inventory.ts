import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateInventory1770000000000 implements MigrationInterface {
  name = 'CreateInventory1770000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS inventory (
        product_id uuid NOT NULL,
        available_quantity integer NOT NULL DEFAULT 0,
        reserved_quantity integer NOT NULL DEFAULT 0,
        updated_at timestamp NOT NULL DEFAULT now(),
        CONSTRAINT inventory_pkey PRIMARY KEY (product_id)
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS inventory_reservations (
        id uuid NOT NULL,
        idempotency_key varchar(120) NOT NULL UNIQUE,
        items jsonb NOT NULL,
        status varchar(32) NOT NULL DEFAULT 'RESERVED',
        created_at timestamp NOT NULL DEFAULT now(),
        CONSTRAINT inventory_reservations_pkey PRIMARY KEY (id)
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS inventory_reservations');
    await queryRunner.query('DROP TABLE IF EXISTS inventory');
  }
}
