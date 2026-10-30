import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateOutboxTable1770000000004 implements MigrationInterface {
  name = 'CreateOutboxTable1770000000004';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS outbox_events (
        id uuid NOT NULL DEFAULT gen_random_uuid(),
        aggregate_type varchar(64) NOT NULL,
        aggregate_id varchar(128) NOT NULL,
        event_type varchar(128) NOT NULL,
        payload jsonb NOT NULL,
        status varchar(32) NOT NULL DEFAULT 'PENDING',
        retry_count integer NOT NULL DEFAULT 0,
        error text,
        created_at timestamp NOT NULL DEFAULT now(),
        updated_at timestamp NOT NULL DEFAULT now(),
        published_at timestamp,
        CONSTRAINT outbox_events_pkey PRIMARY KEY (id)
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS idx_outbox_events_status_created_at
      ON outbox_events (status, created_at)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS outbox_events`);
  }
}
