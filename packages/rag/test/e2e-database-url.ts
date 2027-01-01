/**
 * Guard for PostgreSQL e2e specs: the suite calls resetIndex() (TRUNCATE),
 * so it must never run against a real indexed database.
 */
export function resolveE2eDatabaseUrl(value: string | undefined): string | undefined {
  if (value === undefined || value.trim() === '') {
    return undefined;
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(
      'RAG_DATABASE_URL is malformed. Refusing to run e2e tests; expected postgresql://user:pass@host:5432/<name>_test',
    );
  }

  if (
    (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') ||
    parsed.hostname === ''
  ) {
    throw new Error(
      `RAG_DATABASE_URL must be a PostgreSQL URL with a host (got "${parsed.protocol}"). Refusing to run e2e tests.`,
    );
  }

  let databaseName: string;
  try {
    databaseName = decodeURIComponent(parsed.pathname.slice(1));
  } catch {
    throw new Error('RAG_DATABASE_URL contains an invalid database name. Refusing to run e2e tests.');
  }

  if (databaseName === '' || databaseName.includes('/')) {
    throw new Error(
      'RAG_DATABASE_URL must include a single database name. Refusing to run e2e tests.',
    );
  }

  if (!databaseName.endsWith('_test')) {
    throw new Error(
      `Refusing to run RAG e2e tests against database "${databaseName}": the suite calls resetIndex() and truncates rag_chunks. RAG_DATABASE_URL must point to a dedicated *_test database (e.g. rag_test).`,
    );
  }

  return value;
}
