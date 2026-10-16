import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOutboxVersionAndUpdatedAt1700000000009
  implements MigrationInterface
{
  name = 'AddOutboxVersionAndUpdatedAt1700000000009';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "outbox" ADD COLUMN "version" integer NOT NULL DEFAULT 1`,
    );
    await queryRunner.query(
      `ALTER TABLE "outbox" ADD COLUMN "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "outbox" DROP COLUMN "updatedAt"`);
    await queryRunner.query(`ALTER TABLE "outbox" DROP COLUMN "version"`);
  }
}
