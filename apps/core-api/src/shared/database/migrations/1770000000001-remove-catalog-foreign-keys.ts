import { MigrationInterface, QueryRunner } from 'typeorm';

export class RemoveCatalogForeignKeys1770000000001 implements MigrationInterface {
  name = 'RemoveCatalogForeignKeys1770000000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE inventory DROP CONSTRAINT IF EXISTS inventory_product_fk',
    );
    await queryRunner.query(
      'ALTER TABLE cart_items DROP CONSTRAINT IF EXISTS cart_items_product_fk',
    );
  }

  async down(_queryRunner: QueryRunner): Promise<void> {}
}
