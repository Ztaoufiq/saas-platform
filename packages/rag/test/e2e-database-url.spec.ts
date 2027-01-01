import { resolveE2eDatabaseUrl } from './e2e-database-url.js';

describe('resolveE2eDatabaseUrl', () => {
  it('skips the e2e suite when the variable is absent or empty', () => {
    expect(resolveE2eDatabaseUrl(undefined)).toBeUndefined();
    expect(resolveE2eDatabaseUrl('')).toBeUndefined();
    expect(resolveE2eDatabaseUrl('   ')).toBeUndefined();
  });

  it('accepts a dedicated *_test database, including query parameters', () => {
    const url = 'postgresql://rag:rag_local_dev@rag-postgres:5432/rag_test';
    expect(resolveE2eDatabaseUrl(url)).toBe(url);

    const withParams = 'postgresql://rag:secret@rag-postgres:5432/rag_test?sslmode=require';
    expect(resolveE2eDatabaseUrl(withParams)).toBe(withParams);
  });

  it('refuses a real database name before any destructive query', () => {
    expect(() =>
      resolveE2eDatabaseUrl('postgresql://rag:secret@rag-postgres:5432/rag'),
    ).toThrow(/Refusing to run RAG e2e tests against database "rag".*_test/);
    expect(() =>
      resolveE2eDatabaseUrl('postgresql://rag:secret@rag-postgres:5432/rag_test_prod'),
    ).toThrow(/_test/);
  });

  it('refuses malformed URLs and invalid protocols without leaking credentials', () => {
    expect(() => resolveE2eDatabaseUrl('not-a-url')).toThrow(/malformed/);
    expect(() => resolveE2eDatabaseUrl('http://rag:secret@localhost:5432/rag_test')).toThrow(
      /PostgreSQL URL/,
    );
    expect(() => resolveE2eDatabaseUrl('postgresql:///rag_test')).toThrow(/with a host/);
    expect(() => resolveE2eDatabaseUrl('postgresql://rag:secret@localhost:5432')).toThrow(
      /single database name/,
    );
    expect(() =>
      resolveE2eDatabaseUrl('postgresql://rag:secret@localhost:5432/rag'),
    ).not.toThrow(/secret/);
  });
});
