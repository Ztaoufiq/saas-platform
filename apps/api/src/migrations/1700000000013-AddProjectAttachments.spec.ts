import type { QueryRunner } from 'typeorm';
import { AddProjectAttachments1700000000013 } from './1700000000013-AddProjectAttachments';

describe('AddProjectAttachments1700000000013', () => {
  const migration = new AddProjectAttachments1700000000013();

  const createRunner = () => {
    const query = jest.fn().mockResolvedValue(undefined);
    return { query, runner: { query } as unknown as QueryRunner };
  };

  it('exposes the timestamp-suffixed class name', () => {
    expect(migration.name).toBe('AddProjectAttachments1700000000013');
  });

  it('creates the status enum, table and indexes', async () => {
    const { query, runner } = createRunner();

    await migration.up(runner);

    expect(query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining(
        'CREATE TYPE "public"."project_attachments_status_enum" AS ENUM',
      ),
    );
    expect(query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('CREATE TABLE "project_attachments"'),
    );
    expect(query).toHaveBeenNthCalledWith(
      3,
      `CREATE INDEX "IDX_project_attachments_tenantId" ON "project_attachments" ("tenantId")`,
    );
    expect(query).toHaveBeenNthCalledWith(
      4,
      `CREATE INDEX "IDX_project_attachments_tenantId_projectId" ON "project_attachments" ("tenantId", "projectId")`,
    );
  });

  it('defines the tenant/project/version columns and snake_case names', async () => {
    const { query, runner } = createRunner();

    await migration.up(runner);

    const tableStatement = query.mock.calls[1]?.[0] as string;
    expect(tableStatement).toContain('"tenantId" uuid NOT NULL');
    expect(tableStatement).toContain('"projectId" uuid NOT NULL');
    expect(tableStatement).toContain('"file_name" character varying(255) NOT NULL');
    expect(tableStatement).toContain('"content_type" character varying(255) NOT NULL');
    expect(tableStatement).toContain('"content_length" integer NOT NULL');
    expect(tableStatement).toContain('"checksum_sha256" character varying(64) NOT NULL');
    expect(tableStatement).toContain('"version" integer NOT NULL DEFAULT 1');
  });

  it('drops the indexes, table and enum in reverse order', async () => {
    const { query, runner } = createRunner();

    await migration.down(runner);

    expect(query).toHaveBeenNthCalledWith(
      1,
      `DROP INDEX "IDX_project_attachments_tenantId_projectId"`,
    );
    expect(query).toHaveBeenNthCalledWith(
      2,
      `DROP INDEX "IDX_project_attachments_tenantId"`,
    );
    expect(query).toHaveBeenNthCalledWith(
      3,
      `DROP TABLE "project_attachments"`,
    );
    expect(query).toHaveBeenNthCalledWith(
      4,
      `DROP TYPE "public"."project_attachments_status_enum"`,
    );
  });
});
