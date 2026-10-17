import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBillingVersions1700000000010 implements MigrationInterface {
  name = 'AddBillingVersions1700000000010';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "invoices" ADD COLUMN "version" integer NOT NULL DEFAULT 1`,
    );
    await queryRunner.query(
      `ALTER TABLE "subscriptions" ADD COLUMN "version" integer NOT NULL DEFAULT 1`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "subscriptions" DROP COLUMN "version"`,
    );
    await queryRunner.query(`ALTER TABLE "invoices" DROP COLUMN "version"`);
  }
}
