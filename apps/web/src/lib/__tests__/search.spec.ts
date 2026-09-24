import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const cookieValues = vi.hoisted(() => ({
  token: 'test-token' as string | undefined,
  tenant: 'test-tenant' as string | undefined,
}));

const mockCookiesGet = vi.hoisted(() =>
  vi.fn((name: string) => {
    if (name === 'access_token') {
      return cookieValues.token ? { value: cookieValues.token } : undefined;
    }
    if (name === 'tenant_id') {
      return cookieValues.tenant ? { value: cookieValues.tenant } : undefined;
    }
    return undefined;
  }),
);

vi.mock('next/headers', () => ({
  cookies: vi.fn().mockResolvedValue({
    get: mockCookiesGet,
  }),
}));

const mockFetch = vi.hoisted(() => vi.fn());
vi.stubGlobal('fetch', mockFetch);

import { ApiError } from '../api';
import { searchDocuments } from '../search';

describe('searchDocuments', () => {
  const originalEnv = process.env.SEARCH_SERVICE_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    cookieValues.token = 'test-token';
    cookieValues.tenant = 'test-tenant';
    process.env.SEARCH_SERVICE_URL = 'http://search.test/api/v1';
  });

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.SEARCH_SERVICE_URL;
    } else {
      process.env.SEARCH_SERVICE_URL = originalEnv;
    }
  });

  it('proxies to the search service with auth headers and query params', async () => {
    const results = {
      items: [
        {
          resourceType: 'project',
          resourceId: 'proj-1',
          fields: { name: 'My Project' },
        },
      ],
      total: 1,
      nextFrom: null,
    };
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => results,
    });

    const result = await searchDocuments({ q: 'foo bar', limit: 10, from: 90 });

    expect(result).toEqual(results);

    const [url, init] = mockFetch.mock.calls[0]!;
    expect(url).toBe('http://search.test/api/v1/search?q=foo+bar&limit=10&from=90');
    expect(init.cache).toBe('no-store');

    const headers = Object.fromEntries(Object.entries(init.headers as Record<string, string>));
    expect(headers['Authorization']).toBe('Bearer test-token');
    expect(headers['x-tenant-id']).toBe('test-tenant');
  });

  it('throws ApiError 401 when the access token cookie is missing', async () => {
    cookieValues.token = undefined;

    await expect(
      searchDocuments({ q: 'foo', limit: 20, from: 0 }),
    ).rejects.toMatchObject({ message: 'non authentifié', status: 401 });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('throws ApiError 401 when the tenant cookie is missing', async () => {
    cookieValues.tenant = undefined;

    await expect(
      searchDocuments({ q: 'foo', limit: 20, from: 0 }),
    ).rejects.toMatchObject({ message: 'non authentifié', status: 401 });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('throws ApiError 503 when the search service is unreachable', async () => {
    mockFetch.mockRejectedValueOnce(new Error('ECONNREFUSED'));

    await expect(
      searchDocuments({ q: 'foo', limit: 20, from: 0 }),
    ).rejects.toMatchObject({
      message: 'Service de recherche indisponible',
      status: 503,
    });
  });

  it('throws ApiError 401 when the search service answers 401', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ message: 'Unauthorized' }),
    });

    await expect(
      searchDocuments({ q: 'foo', limit: 20, from: 0 }),
    ).rejects.toMatchObject({ message: 'non authentifié', status: 401 });
  });

  it('throws ApiError with the upstream status on other errors', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 502,
      json: async () => ({}),
    });

    const error = await searchDocuments({
      q: 'foo',
      limit: 20,
      from: 0,
    }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ message: 'Erreur recherche 502', status: 502 });
  });
});