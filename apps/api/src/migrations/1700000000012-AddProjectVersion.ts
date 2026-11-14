import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProjectVersion1700000000012 implements MigrationInterface {
  name = 'AddProjectVersion1700000000012';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "projects" ADD COLUMN "version" integer NOT NULL DEFAULT 1`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "projects" DROP COLUMN "version"`);
  }
}
