import type { QueryRunner } from 'typeorm';
import { AddUserVersionAndUpdatedAt1700000000011 } from './1700000000011-AddUserVersionAndUpdatedAt';

describe('AddUserVersionAndUpdatedAt1700000000011', () => {
  const migration = new AddUserVersionAndUpdatedAt1700000000011();

  const createRunner = () => {
    const query = jest.fn().mockResolvedValue(undefined);
    return { query, runner: { query } as unknown as QueryRunner };
  };

  it('exposes the timestamp-suffixed class name', () => {
    expect(migration.name).toBe('AddUserVersionAndUpdatedAt1700000000011');
  });

  it('adds version and updatedAt with safe defaults', async () => {
    const { query, runner } = createRunner();

    await migration.up(runner);

    expect(query).toHaveBeenNthCalledWith(
      1,
      `ALTER TABLE "users" ADD COLUMN "version" integer NOT NULL DEFAULT 1`,
    );
    expect(query).toHaveBeenNthCalledWith(
      2,
      `ALTER TABLE "users" ADD COLUMN "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`,
    );
  });

  it('drops the columns in reverse order', async () => {
    const { query, runner } = createRunner();

    await migration.down(runner);

    expect(query).toHaveBeenNthCalledWith(
      1,
      `ALTER TABLE "users" DROP COLUMN "updatedAt"`,
    );
    expect(query).toHaveBeenNthCalledWith(
      2,
      `ALTER TABLE "users" DROP COLUMN "version"`,
    );
  });
});
