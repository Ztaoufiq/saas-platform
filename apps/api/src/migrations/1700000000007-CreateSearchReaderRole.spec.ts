import type { QueryRunner } from 'typeorm';
import { CreateSearchReaderRole1700000000007 } from './1700000000007-CreateSearchReaderRole';

interface RecordedQuery {
  sql: string;
  params?: unknown[];
}

interface FakeRoleOptions {
  roleExists: boolean;
  role?: string;
  password?: string;
}

/**
 * Emulates what PostgreSQL answers to the three `format()` lookups issued by
 * the migration: the CREATE ROLE is only produced when the role is missing, the
 * ALTER ROLE and the GRANT CONNECT always are. Statements returned this way are
 * executed and recorded like any other query.
 */
function createQueryRunner(options: FakeRoleOptions): {
  runner: QueryRunner;
  executed: RecordedQuery[];
} {
  const role = options.role ?? 'search_reader';
  const password = options.password ?? 'search_reader';
  const executed: RecordedQuery[] = [];

  const query = jest.fn(
    async (sql: string, params?: unknown[]): Promise<unknown> => {
      executed.push({ sql, params });
      if (sql.includes('CREATE ROLE')) {
        return options.roleExists
          ? []
          : [
              {
                command: `CREATE ROLE "${role}" LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`,
              },
            ];
      }
      if (sql.includes('ALTER ROLE %I WITH PASSWORD %L')) {
        return [
          { command: `ALTER ROLE "${role}" WITH PASSWORD '${password}'` },
        ];
      }
      if (sql.includes('GRANT CONNECT ON DATABASE %I TO %I')) {
        return [{ command: `GRANT CONNECT ON DATABASE "saas" TO "${role}"` }];
      }
      return [];
    },
  );

  return { runner: { query } as unknown as QueryRunner, executed };
}

function statements(executed: RecordedQuery[]): string[] {
  return executed.map(({ sql }) => sql);
}

describe('CreateSearchReaderRole1700000000007', () => {
  const migration = new CreateSearchReaderRole1700000000007();
  const envKeys = [
    'NODE_ENV',
    'SEARCH_READER_ROLE',
    'SEARCH_READER_PASSWORD',
  ] as const;
  let savedEnv: Record<string, string | undefined>;

  beforeEach(() => {
    savedEnv = Object.fromEntries(
      envKeys.map((key) => [key, process.env[key]]),
    );
    envKeys.forEach((key) => {
      delete process.env[key];
    });
    process.env.NODE_ENV = 'test';
  });

  afterEach(() => {
    envKeys.forEach((key) => {
      const value = savedEnv[key];
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    });
  });

  it('creates the role when it is missing, then grants the read-only privileges', async () => {
    const { runner, executed } = createQueryRunner({ roleExists: false });

    await migration.up(runner);

    const sql = statements(executed);
    expect(
      sql.some((statement) => statement.startsWith('CREATE ROLE "search_reader"')),
    ).toBe(true);
    expect(sql).toContain('GRANT USAGE ON SCHEMA public TO search_reader');
    expect(sql).toContain(
      'GRANT SELECT ON ALL TABLES IN SCHEMA public TO search_reader',
    );
    expect(sql).toContain(
      'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO search_reader',
    );
    // Read-only guarantee: every GRANT is a CONNECT, a USAGE or a SELECT.
    const grants = sql.filter((statement) => statement.startsWith('GRANT'));
    expect(grants.length).toBeGreaterThan(0);
    expect(
      grants.every((grant) => /^GRANT (CONNECT|USAGE|SELECT)\b/.test(grant)),
    ).toBe(true);
  });

  it('skips CREATE ROLE when the role already exists but replays the grants', async () => {
    const { runner, executed } = createQueryRunner({ roleExists: true });

    await migration.up(runner);

    const sql = statements(executed);
    expect(
      sql.some((statement) => statement.startsWith('CREATE ROLE')),
    ).toBe(false);
    expect(sql).toContain('GRANT USAGE ON SCHEMA public TO search_reader');
    expect(sql).toContain(
      'GRANT SELECT ON ALL TABLES IN SCHEMA public TO search_reader',
    );
    expect(sql).toContain(
      'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO search_reader',
    );
  });

  it('rotates the password of an existing role so a new secret takes effect', async () => {
    process.env.SEARCH_READER_PASSWORD = 'rotated-secret';
    const { runner, executed } = createQueryRunner({
      roleExists: true,
      password: 'rotated-secret',
    });

    await migration.up(runner);

    expect(statements(executed)).toContain(
      'ALTER ROLE "search_reader" WITH PASSWORD \'rotated-secret\'',
    );
    const alterQuery = executed.find(({ sql }) =>
      sql.includes('ALTER ROLE %I WITH PASSWORD %L'),
    );
    expect(alterQuery?.params).toEqual(['search_reader', 'rotated-secret']);
  });

  it('honors SEARCH_READER_ROLE', async () => {
    process.env.SEARCH_READER_ROLE = 'search_reader_replica';
    const { runner, executed } = createQueryRunner({
      roleExists: true,
      role: 'search_reader_replica',
    });

    await migration.up(runner);

    expect(statements(executed)).toContain(
      'GRANT USAGE ON SCHEMA public TO search_reader_replica',
    );
    expect(executed[0]?.params).toEqual([
      'search_reader_replica',
      'search_reader',
    ]);
  });

  it('rejects an invalid SEARCH_READER_ROLE before any query, in up and down', async () => {
    process.env.SEARCH_READER_ROLE = 'bad role"; DROP TABLE "users';
    const { runner, executed } = createQueryRunner({ roleExists: true });

    await expect(migration.up(runner)).rejects.toThrow(/SEARCH_READER_ROLE/);
    expect(executed).toHaveLength(0);

    await expect(migration.down(runner)).rejects.toThrow(/SEARCH_READER_ROLE/);
    expect(executed).toHaveLength(0);
  });

  it('drops the owned objects before the role itself', async () => {
    const { runner, executed } = createQueryRunner({ roleExists: true });

    await migration.down(runner);

    const sql = statements(executed);
    expect(sql).toHaveLength(2);
    // DROP OWNED BY stays guarded by the role existence check so it is only
    // executed when the role is present.
    expect(sql[0]).toContain('DROP OWNED BY');
    expect(sql[0]).toContain('pg_catalog.pg_roles');
    expect(sql[0]).toContain('EXECUTE format');
    expect(sql[1]).toBe('DROP ROLE IF EXISTS search_reader');
  });

  it('keeps down() a safe no-op when the role is absent', async () => {
    const { runner, executed } = createQueryRunner({ roleExists: false });

    await expect(migration.down(runner)).resolves.toBeUndefined();

    const sql = statements(executed);
    // No bare DROP OWNED BY statement: only the guarded block may issue it.
    expect(sql).not.toContain('DROP OWNED BY search_reader');
    expect(sql[1]).toBe('DROP ROLE IF EXISTS search_reader');
  });

  it('skips explicitly in production and staging (role provisioned by Terraform on RDS)', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      for (const nodeEnv of ['production', 'staging']) {
        process.env.NODE_ENV = nodeEnv;
        delete process.env.SEARCH_READER_PASSWORD;
        const { runner, executed } = createQueryRunner({ roleExists: true });

        await expect(migration.up(runner)).resolves.toBeUndefined();
        expect(executed).toHaveLength(0);
      }

      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Skipping search_reader role provisioning'),
      );
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Terraform'),
      );
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('skips down() in production and staging (role managed by Terraform)', async () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      for (const nodeEnv of ['production', 'staging']) {
        process.env.NODE_ENV = nodeEnv;
        const { runner, executed } = createQueryRunner({ roleExists: true });

        await expect(migration.down(runner)).resolves.toBeUndefined();
        expect(executed).toHaveLength(0);
      }
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('Skipping search_reader role drop'),
      );
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('falls back to the development password outside production and staging', async () => {
    for (const nodeEnv of ['development', 'test']) {
      process.env.NODE_ENV = nodeEnv;
      const { runner, executed } = createQueryRunner({ roleExists: true });

      await migration.up(runner);

      expect(executed[0]?.params).toEqual(['search_reader', 'search_reader']);
    }
  });

  it('passes the password as a query parameter instead of inlining it in SQL', async () => {
    process.env.SEARCH_READER_PASSWORD = 'p@ss w0rd\'; --';
    const { runner, executed } = createQueryRunner({
      roleExists: true,
      password: 'p@ss w0rd\'; --',
    });

    await migration.up(runner);

    // Only the `format()` templates composed by the migration matter here: the
    // DDL they return is quoted by PostgreSQL itself.
    const templates = executed.filter(({ sql }) => sql.includes('format('));
    const [createTemplate, rotateTemplate] = templates;
    expect(createTemplate?.sql).toContain('PASSWORD %L');
    expect(createTemplate?.sql).toContain('$2');
    expect(createTemplate?.params?.[1]).toBe('p@ss w0rd\'; --');
    expect(rotateTemplate?.params?.[1]).toBe('p@ss w0rd\'; --');
    expect(
      templates.every(({ sql }) => !sql.includes('p@ss w0rd')),
    ).toBe(true);
  });
});
