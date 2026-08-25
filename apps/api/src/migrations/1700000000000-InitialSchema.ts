import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1700000000000 implements MigrationInterface {
  name = 'InitialSchema1700000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Create enum type for user roles
    await queryRunner.query(`
      CREATE TYPE "public"."users_role_enum" AS ENUM('owner', 'admin', 'member')
    `);

    // Create tenants table
    await queryRunner.query(`
      CREATE TABLE "tenants" (
        "id" uuid NOT NULL,
        "name" character varying(120) NOT NULL,
        "slug" character varying(80) NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_tenants" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_tenants_slug" ON "tenants" ("slug")
    `);

    // Create users table
    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" uuid NOT NULL,
        "tenantId" uuid NOT NULL,
        "email" character varying(255) NOT NULL,
        "displayName" character varying(120) NOT NULL,
        "role" "public"."users_role_enum" NOT NULL DEFAULT 'member',
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_users" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_users_tenantId" ON "users" ("tenantId")
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_users_tenantId_email" ON "users" ("tenantId", "email")
    `);

    // Create projects table
    await queryRunner.query(`
      CREATE TABLE "projects" (
        "id" uuid NOT NULL,
        "tenantId" uuid NOT NULL,
        "name" character varying(120) NOT NULL,
        "slug" character varying(80) NOT NULL,
        "description" text,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_projects" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(`
      CREATE INDEX "IDX_projects_tenantId" ON "projects" ("tenantId")
    `);
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_projects_tenantId_slug" ON "projects" ("tenantId", "slug")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_projects_tenantId_slug"`);
    await queryRunner.query(`DROP INDEX "IDX_projects_tenantId"`);
    await queryRunner.query(`DROP TABLE "projects"`);
    await queryRunner.query(`DROP INDEX "IDX_users_tenantId_email"`);
    await queryRunner.query(`DROP INDEX "IDX_users_tenantId"`);
    await queryRunner.query(`DROP TABLE "users"`);
    await queryRunner.query(`DROP TYPE "public"."users_role_enum"`);
    await queryRunner.query(`DROP INDEX "IDX_tenants_slug"`);
    await queryRunner.query(`DROP TABLE "tenants"`);
  }
}
