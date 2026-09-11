import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateProducts1770000000000 implements MigrationInterface {
  name = 'CreateProducts1770000000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS products (
        id uuid NOT NULL,
        name varchar(255) NOT NULL,
        description text,
        price numeric(12, 2) NOT NULL,
        active boolean NOT NULL DEFAULT true,
        created_at timestamp NOT NULL DEFAULT now(),
        updated_at timestamp NOT NULL DEFAULT now(),
        CONSTRAINT products_pkey PRIMARY KEY (id)
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS products');
  }
}
