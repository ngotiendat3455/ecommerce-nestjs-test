import { MigrationInterface, QueryRunner } from 'typeorm';

export class RemoveStaleProductForeignKey1770000000003 implements MigrationInterface {
  name = 'RemoveStaleProductForeignKey1770000000003';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE cart_items DROP CONSTRAINT IF EXISTS cart_items_product_id_fkey',
    );
    await queryRunner.query(
      'ALTER TABLE inventory DROP CONSTRAINT IF EXISTS inventory_product_id_fkey',
    );
  }

  async down(_queryRunner: QueryRunner): Promise<void> {}
}
