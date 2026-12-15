import { MigrationInterface, QueryRunner } from 'typeorm';
import { Environment } from '../config/env.validation';

const DEFAULT_ROLE = 'search_reader';
const DEFAULT_PASSWORD = 'search_reader';
const IDENTIFIER_PATTERN = /^[a-z_][a-z0-9_]{0,62}$/;

// Reused from the API bootstrap guards: the dev/test defaults below are only
// tolerated outside these environments.
const STRICT_ENVIRONMENTS: ReadonlySet<Environment> = new Set([
  Environment.Production,
  Environment.Staging,
]);

/**
 * Read-only PostgreSQL role used by the search service (`POSTGRES_RO_*`).
 *
 * The search worker only SELECTs source rows to build Elasticsearch documents:
 * the database — not the application code — is what guarantees it can never
 * write. The role therefore gets CONNECT on the current database, USAGE on the
 * `public` schema and SELECT on its tables, and nothing else: no INSERT, no
 * UPDATE, no DELETE, no CREATE.
 *
 * It lives with the API migrations (the API owns the `public` schema) so it is
 * provisioned by `npm run migration:run -w @saas/api`, with the same role that
 * owns the tables, before `npm run start:worker -w @saas/search` runs.
 *
 * Prerequisites beyond the previous migrations: CREATE ROLE needs the
 * CREATEROLE privilege on the role running the migrations (the local compose
 * stack runs them as a superuser) and GRANT ON DATABASE needs ownership of the
 * database — a stock RDS role has neither, so the role has to be provisioned
 * there by the platform (Terraform) instead.
 *
 * Re-running the migration is safe: the password is rotated from
 * SEARCH_READER_PASSWORD, so rotating the secret in the environment actually
 * takes effect. The fallback password is a development/test convenience and is
 * rejected in production/staging.
 *
 * WARNING: the generated DDL carries the password in clear text (e.g.
 * `ALTER ROLE ... PASSWORD '...'`). Never enable TypeORM SQL `query` logging
 * nor PostgreSQL `log_statement=all` while this migration runs, or the secret
 * would leak into the logs.
 */
export class CreateSearchReaderRole1700000000007 implements MigrationInterface {
  name = 'CreateSearchReaderRole1700000000007';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Production/staging (RDS): the role is provisioned by Terraform using the
    // platform superuser because the migration role is not CREATEROLE on RDS.
    // Skip explicitly to keep this migration safe/idempotent in strict envs.
    if (this.isStrictEnv()) {
      console.warn(
        '[migration:1700000000007] Skipping search_reader role provisioning in production/staging: the role is provisioned by Terraform (RDS non-superuser).',
      );
      return;
    }

    // Both are resolved before any query so a misconfiguration fails fast.
    const role = this.role();
    const password = this.password();

    // CREATE ROLE has no IF NOT EXISTS in PostgreSQL: build the DDL with
    // format() (safe quoting) and skip it when the role already exists.
    const [create] = await queryRunner.query(
      `SELECT format(
         'CREATE ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS',
         $1, $2
       ) AS command
       WHERE NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = $1)`,
      [role, password],
    );
    if (create) {
      await queryRunner.query(create.command);
    }

    // Unconditional: a previous run must not leave a stale password behind.
    const [rotate] = await queryRunner.query(
      `SELECT format('ALTER ROLE %I WITH PASSWORD %L', $1, $2) AS command`,
      [role, password],
    );
    await queryRunner.query(rotate.command);

    // The `${role}` interpolations below are safe: role() validated the
    // identifier against IDENTIFIER_PATTERN before the first query.
    const [connect] = await queryRunner.query(
      `SELECT format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), $1) AS command`,
      [role],
    );
    await queryRunner.query(connect.command);
    await queryRunner.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
    await queryRunner.query(
      `GRANT SELECT ON ALL TABLES IN SCHEMA public TO ${role}`,
    );
    // Default privileges only cover the objects created by the role executing
    // this statement (the schema owner here), which is what keeps the tables
    // created by later migrations readable.
    await queryRunner.query(
      `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO ${role}`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (this.isStrictEnv()) {
      console.warn(
        '[migration:1700000000007] Skipping search_reader role drop in production/staging: the role is managed by Terraform (RDS non-superuser).',
      );
      return;
    }

    const role = this.role();

    // Idempotent: when the role is absent, DROP OWNED BY would fail and would
    // prevent DROP ROLE IF EXISTS from being reached. Only revoke the owned
    // objects when the role exists; DROP ROLE IF EXISTS is always safe.
    // The `${role}` interpolation is safe: role() validated the identifier
    // against IDENTIFIER_PATTERN before this query.
    await queryRunner.query(
      `DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = '${role}') THEN
    EXECUTE format('DROP OWNED BY %I', '${role}');
  END IF;
END
$$;`,
    );
    await queryRunner.query(`DROP ROLE IF EXISTS ${role}`);
  }

  private role(): string {
    const role = process.env.SEARCH_READER_ROLE ?? DEFAULT_ROLE;
    if (!IDENTIFIER_PATTERN.test(role)) {
      throw new Error(
        `Invalid SEARCH_READER_ROLE: expected a lowercase PostgreSQL identifier, got "${role}"`,
      );
    }
    return role;
  }

  private password(): string {
    const password = process.env.SEARCH_READER_PASSWORD;
    if (password && password.length > 0) {
      return password;
    }
    if (this.isStrictEnv()) {
      throw new Error(
        'SEARCH_READER_PASSWORD is required to provision the search_reader role in production/staging',
      );
    }
    return DEFAULT_PASSWORD;
  }

  private isStrictEnv(): boolean {
    const nodeEnv = (process.env.NODE_ENV ?? '').trim().toLowerCase();
    return STRICT_ENVIRONMENTS.has(nodeEnv as Environment);
  }
}
