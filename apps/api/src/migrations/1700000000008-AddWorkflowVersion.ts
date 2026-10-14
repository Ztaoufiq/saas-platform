import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddWorkflowVersion1700000000008 implements MigrationInterface {
  name = 'AddWorkflowVersion1700000000008';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "workflows" ADD COLUMN "version" integer NOT NULL DEFAULT 1`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "workflows" DROP COLUMN "version"`);
  }
}
