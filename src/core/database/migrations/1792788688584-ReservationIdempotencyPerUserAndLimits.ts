import { MigrationInterface, QueryRunner } from 'typeorm';

// why: edited by hand: the generator recreated an unrelated index with reversed columns and did not
// drop the column default before changing the enum type, which Postgres rejects.
export class ReservationIdempotencyPerUserAndLimits1792788688584 implements MigrationInterface {
  name = 'ReservationIdempotencyPerUserAndLimits1792788688584';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."reservations_status_enum" ADD VALUE 'refund_required'`,
    );
    await queryRunner.query(
      `ALTER TABLE "reservations" DROP CONSTRAINT "UQ_6b0a68b6082ee14612e6b5cbc44"`,
    );
    await queryRunner.query(
      `ALTER TABLE "reservations" ADD CONSTRAINT "CHK_adf2d759beb335cc9b14d137a6" CHECK ("quantity" >= 1 AND "quantity" <= 6)`,
    );
    await queryRunner.query(
      `ALTER TABLE "reservations" ADD CONSTRAINT "UQ_reservations_user_idempotency_key" UNIQUE ("user_id", "idempotency_key")`,
    );
  }

  // why: Postgres cannot remove an enum value, so the type is rebuilt. This fails if any row already
  // has `refund_required`.
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "reservations" DROP CONSTRAINT "UQ_reservations_user_idempotency_key"`,
    );
    await queryRunner.query(
      `ALTER TABLE "reservations" DROP CONSTRAINT "CHK_adf2d759beb335cc9b14d137a6"`,
    );
    await queryRunner.query(
      `ALTER TABLE "reservations" ADD CONSTRAINT "UQ_6b0a68b6082ee14612e6b5cbc44" UNIQUE ("idempotency_key")`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."reservations_status_enum_old" AS ENUM('pending', 'paid', 'expired', 'cancelled')`,
    );
    await queryRunner.query(
      `ALTER TABLE "reservations" ALTER COLUMN "status" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TABLE "reservations" ALTER COLUMN "status" TYPE "public"."reservations_status_enum_old" USING "status"::"text"::"public"."reservations_status_enum_old"`,
    );
    await queryRunner.query(`DROP TYPE "public"."reservations_status_enum"`);
    await queryRunner.query(
      `ALTER TYPE "public"."reservations_status_enum_old" RENAME TO "reservations_status_enum"`,
    );
    await queryRunner.query(
      `ALTER TABLE "reservations" ALTER COLUMN "status" SET DEFAULT 'pending'`,
    );
  }
}
