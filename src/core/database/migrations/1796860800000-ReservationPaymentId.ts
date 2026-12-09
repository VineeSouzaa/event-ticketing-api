import { MigrationInterface, QueryRunner } from 'typeorm';

export class ReservationPaymentId1796860800000 implements MigrationInterface {
  name = 'ReservationPaymentId1796860800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "reservations" ADD "payment_id" character varying`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "reservations" DROP COLUMN "payment_id"`,
    );
  }
}
