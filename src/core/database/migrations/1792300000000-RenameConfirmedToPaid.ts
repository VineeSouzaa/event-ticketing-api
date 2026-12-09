import { MigrationInterface, QueryRunner } from 'typeorm';

export class RenameConfirmedToPaid1792300000000 implements MigrationInterface {
  name = 'RenameConfirmedToPaid1792300000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."reservations_status_enum" RENAME VALUE 'confirmed' TO 'paid'`,
    );
    await queryRunner.query(
      `ALTER TABLE "reservations" RENAME COLUMN "confirmed_at" TO "paid_at"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "reservations" RENAME COLUMN "paid_at" TO "confirmed_at"`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."reservations_status_enum" RENAME VALUE 'paid' TO 'confirmed'`,
    );
  }
}
