import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateInventoryOutboxTable1770000000002
  implements MigrationInterface
{
  name = 'CreateInventoryOutboxTable1770000000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "inventory_outbox_events" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "aggregate_type" character varying(64) NOT NULL,
        "aggregate_id" character varying(128) NOT NULL,
        "event_type" character varying(128) NOT NULL,
        "payload" jsonb NOT NULL,
        "status" character varying(32) NOT NULL DEFAULT 'PENDING',
        "retry_count" integer NOT NULL DEFAULT 0,
        "error" text,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        "published_at" TIMESTAMP,
        CONSTRAINT "PK_inventory_outbox_events" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_inventory_outbox_status_created_at"
      ON "inventory_outbox_events" ("status", "created_at")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_inventory_outbox_status_created_at"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "inventory_outbox_events"`);
  }
}
