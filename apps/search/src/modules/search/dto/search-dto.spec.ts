import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { MAX_SEARCH_FROM } from '../../../core/application/use-cases/search.use-case';
import { DeleteResourceDto } from './delete-resource.dto';
import { ReindexDto } from './reindex.dto';
import { SearchQueryDto } from './search-query.dto';
import {
  ReconcileResponseDto,
  SearchHitResponseDto,
  SearchResponseDto,
} from './search-response.dto';

async function violations(dto: object): Promise<number> {
  // Mirror the global ValidationPipe of main.ts (whitelist + forbidNonWhitelisted).
  const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
  return errors.length;
}

describe('SearchQueryDto', () => {
  const build = (value: Record<string, unknown>): SearchQueryDto =>
    plainToInstance(SearchQueryDto, value);

  it('accepts a valid bounded search', async () => {
    expect(await violations(build({ q: 'acme', limit: '20', from: '0' }))).toBe(0);
  });

  it.each(['a', ''])('rejects a too short query (%j)', async (q) => {
    expect(await violations(build({ q }))).toBeGreaterThan(0);
  });

  it('rejects an over-long query', async () => {
    expect(await violations(build({ q: 'x'.repeat(101) }))).toBeGreaterThan(0);
  });

  it.each(['0', '101', 'abc'])('rejects an invalid limit (%j)', async (limit) => {
    expect(await violations(build({ q: 'acme', limit }))).toBeGreaterThan(0);
  });

  it('rejects a boolean limit (no implicit coercion)', async () => {
    expect(await violations(build({ q: 'acme', limit: true }))).toBeGreaterThan(0);
  });

  it('rejects a boolean from (no implicit coercion)', async () => {
    expect(await violations(build({ q: 'acme', from: true }))).toBeGreaterThan(0);
  });

  it.each(['-1', '1.5', 'abc', String(MAX_SEARCH_FROM + 1)])(
    'rejects an invalid from (%j)',
    async (from) => {
      expect(await violations(build({ q: 'acme', from }))).toBeGreaterThan(0);
    },
  );

  it('rejects unknown properties (whitelist)', async () => {
    expect(await violations(build({ q: 'acme', evil: 'x' }))).toBeGreaterThan(0);
  });
});

describe('ReindexDto', () => {
  const build = (value: Record<string, unknown>): ReindexDto =>
    plainToInstance(ReindexDto, value);

  it('accepts a page size within bounds (string coercion)', async () => {
    expect(await violations(build({ limit: '50' }))).toBe(0);
  });

  it.each(['0', '501'])('rejects an out-of-range limit (%j)', async (limit) => {
    expect(await violations(build({ limit }))).toBeGreaterThan(0);
  });

  it('rejects a boolean limit (no implicit coercion)', async () => {
    expect(await violations(build({ limit: true }))).toBeGreaterThan(0);
  });
});

describe('response DTOs (swagger projection shapes)', () => {
  it('instantiates the response DTOs with their documented fields', () => {
    const hit = new SearchHitResponseDto();
    hit.resourceType = 'project';
    hit.resourceId = 'project-1';
    hit.fields = { name: 'Acme' };

    const search = new SearchResponseDto();
    search.items = [hit];
    search.total = 1;
    search.nextFrom = 2;

    const reconcile = new ReconcileResponseDto();
    reconcile.scanned = 10;
    reconcile.repaired = 2;

    expect(search).toEqual({
      items: [{ resourceType: 'project', resourceId: 'project-1', fields: { name: 'Acme' } }],
      total: 1,
      nextFrom: 2,
    });
    expect(reconcile).toEqual({ scanned: 10, repaired: 2 });
  });
});

describe('DeleteResourceDto', () => {
  const valid = { resourceType: 'project', resourceId: 'p1' };

  it('accepts a valid deletion target', async () => {
    expect(await violations(plainToInstance(DeleteResourceDto, valid))).toBe(0);
  });

  it('rejects an unsupported resource type', async () => {
    expect(await violations(plainToInstance(DeleteResourceDto, { ...valid, resourceType: 'billing' }))).toBeGreaterThan(0);
  });

  it('rejects an empty resourceId', async () => {
    expect(await violations(plainToInstance(DeleteResourceDto, { ...valid, resourceId: '' }))).toBeGreaterThan(0);
  });
});