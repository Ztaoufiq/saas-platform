import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProjectAttachments1700000000013
  implements MigrationInterface
{
  name = 'AddProjectAttachments1700000000013';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE "public"."project_attachments_status_enum" AS ENUM('pending', 'active')
    `);
    await queryRunner.query(`
      CREATE TABLE "project_attachments" (
        "id" uuid NOT NULL,
        "tenantId" uuid NOT NULL,
        "projectId" uuid NOT NULL,
        "file_name" character varying(255) NOT NULL,
        "content_type" character varying(255) NOT NULL,
        "content_length" integer NOT NULL,
        "checksum_sha256" character varying(64) NOT NULL,
        "status" "public"."project_attachments_status_enum" NOT NULL DEFAULT 'pending',
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        "version" integer NOT NULL DEFAULT 1,
        CONSTRAINT "PK_project_attachments" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_project_attachments_tenantId" ON "project_attachments" ("tenantId")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_project_attachments_tenantId_projectId" ON "project_attachments" ("tenantId", "projectId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "IDX_project_attachments_tenantId_projectId"`,
    );
    await queryRunner.query(
      `DROP INDEX "IDX_project_attachments_tenantId"`,
    );
    await queryRunner.query(`DROP TABLE "project_attachments"`);
    await queryRunner.query(
      `DROP TYPE "public"."project_attachments_status_enum"`,
    );
  }
}
