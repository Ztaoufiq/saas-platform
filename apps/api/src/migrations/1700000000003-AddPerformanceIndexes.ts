import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPerformanceIndexes1700000000003 implements MigrationInterface {
  name = 'AddPerformanceIndexes1700000000003';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE INDEX "IDX_users_tenantId_createdAt" ON "users" ("tenantId", "createdAt")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_projects_tenantId_createdAt" ON "projects" ("tenantId", "createdAt")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_invoices_tenantId_created_at" ON "invoices" ("tenantId", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_invoices_tenantId_status_created_at" ON "invoices" ("tenantId", "status", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_subscriptions_tenantId_created_at" ON "subscriptions" ("tenantId", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_subscriptions_status" ON "subscriptions" ("status")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_workflows_tenantId_created_at" ON "workflows" ("tenantId", "created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "IDX_workflows_tenantId_created_at"`,
    );
    await queryRunner.query(`DROP INDEX "IDX_subscriptions_status"`);
    await queryRunner.query(
      `DROP INDEX "IDX_subscriptions_tenantId_created_at"`,
    );
    await queryRunner.query(
      `DROP INDEX "IDX_invoices_tenantId_status_created_at"`,
    );
    await queryRunner.query(
      `DROP INDEX "IDX_invoices_tenantId_created_at"`,
    );
    await queryRunner.query(
      `DROP INDEX "IDX_projects_tenantId_createdAt"`,
    );
    await queryRunner.query(`DROP INDEX "IDX_users_tenantId_createdAt"`);
  }
}
