import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddReservationIdDefault1770000000001 implements MigrationInterface {
  name = 'AddReservationIdDefault1770000000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE inventory_reservations ALTER COLUMN id SET DEFAULT uuid_generate_v4()`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE inventory_reservations ALTER COLUMN id DROP DEFAULT`,
    );
  }
}
