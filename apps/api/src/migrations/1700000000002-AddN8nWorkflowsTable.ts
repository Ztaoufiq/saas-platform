import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddN8nWorkflowsTable1700000000002 implements MigrationInterface {
  name = 'AddN8nWorkflowsTable1700000000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "workflows" (
        "id" uuid NOT NULL,
        "tenantId" uuid NOT NULL,
        "name" character varying(200) NOT NULL,
        "n8n_workflow_id" character varying(200) NOT NULL,
        "webhook_url" text NOT NULL,
        "event_type" character varying(100) NOT NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_workflows" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_workflows_tenantId" ON "workflows" ("tenantId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_workflows_tenantId_event_type" ON "workflows" ("tenantId", "event_type")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "IDX_workflows_tenantId_event_type"`,
    );
    await queryRunner.query(`DROP INDEX "IDX_workflows_tenantId"`);
    await queryRunner.query(`DROP TABLE "workflows"`);
  }
}
