import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOutboxTable1700000000004 implements MigrationInterface {
  name = 'AddOutboxTable1700000000004';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "outbox" (
        "id" uuid NOT NULL,
        "tenantId" uuid NOT NULL,
        "type" character varying NOT NULL,
        "payload" jsonb NOT NULL,
        "occurredAt" TIMESTAMP WITH TIME ZONE NOT NULL,
        "status" character varying NOT NULL DEFAULT 'PENDING',
        "attempts" integer NOT NULL DEFAULT 0,
        "lastError" text,
        "processedAt" TIMESTAMP WITH TIME ZONE,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_outbox" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_outbox_tenantId" ON "outbox" ("tenantId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_outbox_status" ON "outbox" ("status")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_outbox_status_createdAt" ON "outbox" ("status", "createdAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "IDX_outbox_status_createdAt"`,
    );
    await queryRunner.query(`DROP INDEX "IDX_outbox_status"`);
    await queryRunner.query(`DROP INDEX "IDX_outbox_tenantId"`);
    await queryRunner.query(`DROP TABLE "outbox"`);
  }
}
