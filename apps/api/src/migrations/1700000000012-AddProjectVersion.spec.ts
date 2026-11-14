import type { QueryRunner } from 'typeorm';
import { AddProjectVersion1700000000012 } from './1700000000012-AddProjectVersion';

describe('AddProjectVersion1700000000012', () => {
  const migration = new AddProjectVersion1700000000012();

  const createRunner = () => {
    const query = jest.fn().mockResolvedValue(undefined);
    return { query, runner: { query } as unknown as QueryRunner };
  };

  it('exposes the timestamp-suffixed class name', () => {
    expect(migration.name).toBe('AddProjectVersion1700000000012');
  });

  it('adds the version column with a safe default', async () => {
    const { query, runner } = createRunner();

    await migration.up(runner);

    expect(query).toHaveBeenCalledWith(
      `ALTER TABLE "projects" ADD COLUMN "version" integer NOT NULL DEFAULT 1`,
    );
  });

  it('drops the version column', async () => {
    const { query, runner } = createRunner();

    await migration.down(runner);

    expect(query).toHaveBeenCalledWith(
      `ALTER TABLE "projects" DROP COLUMN "version"`,
    );
  });
});
