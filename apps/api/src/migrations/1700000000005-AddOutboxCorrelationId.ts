import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOutboxCorrelationId1700000000005 implements MigrationInterface {
  name = 'AddOutboxCorrelationId1700000000005';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "outbox" ADD "correlationId" character varying`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "outbox" DROP COLUMN "correlationId"`);
  }
}