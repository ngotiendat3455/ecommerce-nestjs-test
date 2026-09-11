import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUserPasswordHash1770000000002 implements MigrationInterface {
  name = 'AddUserPasswordHash1770000000002';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash varchar(255)`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE users DROP COLUMN IF EXISTS password_hash`,
    );
  }
}
