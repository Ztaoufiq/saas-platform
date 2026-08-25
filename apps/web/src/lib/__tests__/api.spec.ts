import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockCookiesGet = vi.hoisted(() =>
  vi.fn((name: string) => {
    if (name === 'access_token') return { value: 'test-token' };
    if (name === 'tenant_id') return { value: 'test-tenant' };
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

import { ApiError, apiFetch, fetchCurrentUser } from '../api';

describe('ApiError', () => {
  it('has correct name, message and status', () => {
    const error = new ApiError('Not found', 404);
    expect(error.name).toBe('ApiError');
    expect(error.message).toBe('Not found');
    expect(error.status).toBe(404);
  });

  it('is an instance of Error', () => {
    const error = new ApiError('fail', 500);
    expect(error).toBeInstanceOf(Error);
  });
});

describe('apiFetch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_API_URL = 'http://api.test/api/v1';
  });

  it('sends correct headers and url on success', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ data: 'ok' }),
    });

    const result = await apiFetch<{ data: string }>('/test');

    expect(mockFetch).toHaveBeenCalledOnce();
    const [url, init] = mockFetch.mock.calls[0]!;
    expect(url).toBe('http://api.test/api/v1/test');
    expect(init.cache).toBe('no-store');

    const headers = init.headers as Headers;
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('Authorization')).toBe('Bearer test-token');
    expect(headers.get('x-tenant-id')).toBe('test-tenant');

    expect(result).toEqual({ data: 'ok' });
  });

  it('throws ApiError on 401 with message from body', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ message: 'Unauthorized' }),
    });

    await expect(apiFetch('/secret')).rejects.toThrow(ApiError);

    try {
      await apiFetch('/secret');
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).message).toBe('Unauthorized');
      expect((error as ApiError).status).toBe(401);
    }
  });

  it('throws ApiError with fallback message when body has no message', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({}),
    });

    await expect(apiFetch('/fail')).rejects.toThrow('Erreur API 500');
  });

  it('throws ApiError with fallback message when body is unparseable', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 502,
      json: async () => {
        throw new Error('bad json');
      },
    });

    await expect(apiFetch('/fail')).rejects.toThrow('Erreur API 502');
  });

  it('joins array messages into a single string', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({
        message: ['Name is required', 'Slug is invalid'],
      }),
    });

    await expect(apiFetch('/validate')).rejects.toThrow(
      'Name is required Slug is invalid',
    );
  });

  it('returns undefined for 204 responses', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 204,
    });

    const result = await apiFetch('/no-content');
    expect(result).toBeUndefined();
  });
});

describe('fetchCurrentUser', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_API_URL = 'http://api.test/api/v1';
  });

  it('returns user data on success', async () => {
    const user = { id: 'u1', tenantId: 't1', email: 'a@b.com', role: 'admin' };
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => user,
    });

    const result = await fetchCurrentUser();
    expect(result).toEqual(user);
  });

  it('returns null on 401', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ message: 'Unauthorized' }),
    });

    const result = await fetchCurrentUser();
    expect(result).toBeNull();
  });

  it('rethrows non-401 errors', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      json: async () => ({ message: 'Server error' }),
    });

    await expect(fetchCurrentUser()).rejects.toThrow(ApiError);
  });
});
