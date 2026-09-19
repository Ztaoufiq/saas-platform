import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTenantEmailDomain1700000000006 implements MigrationInterface {
  name = 'AddTenantEmailDomain1700000000006';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "tenants" ADD "emailDomain" character varying(255)`,
    );

    // Backfill from the first owner's email domain. DISTINCT ON (domain)
    // keeps the earliest tenant per domain only: legacy registrations
    // (slug = local-part) may hold several tenants on the same domain, and a
    // blind per-tenant backfill would make the unique partial index below
    // impossible to build. Remaining tenants keep NULL until their next
    // registration, which will re-join the canonical tenant of their domain.
    await queryRunner.query(`
      UPDATE "tenants" t
      SET "emailDomain" = d.domain
      FROM (
        SELECT DISTINCT ON (LOWER(split_part(u."email", '@', 2)))
               LOWER(split_part(u."email", '@', 2)) AS domain,
               u."tenantId"
        FROM "users" u
        WHERE u."role" = 'owner'
          AND u."email" LIKE '%@%'
        ORDER BY LOWER(split_part(u."email", '@', 2)), u."createdAt" ASC
      ) d
      WHERE d."tenantId" = t.id
    `);

    // Exactly one tenant per email domain (partial index: NULLs excluded).
    await queryRunner.query(`
      CREATE UNIQUE INDEX "IDX_tenants_emailDomain"
      ON "tenants" ("emailDomain")
      WHERE "emailDomain" IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "IDX_tenants_emailDomain"`);
    await queryRunner.query(
      `ALTER TABLE "tenants" DROP COLUMN "emailDomain"`,
    );
  }
}