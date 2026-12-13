import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOrderExpiresAt1770000000005 implements MigrationInterface {
  name = 'AddOrderExpiresAt1770000000005';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "orders"
      ADD COLUMN IF NOT EXISTS "expires_at" TIMESTAMP NULL
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_orders_awaiting_payment_expires_at"
      ON "orders" ("status", "expires_at")
      WHERE "status" = 'AWAITING_PAYMENT'
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_orders_awaiting_payment_expires_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "orders" DROP COLUMN IF EXISTS "expires_at"`,
    );
  }
}
