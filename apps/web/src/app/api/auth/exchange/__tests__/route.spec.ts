import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockCookiesSet = vi.hoisted(() => vi.fn());
vi.mock('next/headers', () => ({
  cookies: vi.fn().mockResolvedValue({
    get: vi.fn(() => undefined),
    set: mockCookiesSet,
  }),
}));

const mockFetch = vi.hoisted(() => vi.fn());
vi.stubGlobal('fetch', mockFetch);

import { POST } from '../route';

describe('POST /api/auth/exchange', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_API_URL = 'http://api.test/api/v1';
  });

  it('returns 400 on invalid JSON body', async () => {
    const req = new NextRequest('http://localhost/api/auth/exchange', {
      method: 'POST',
      body: 'not-json',
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.error).toBe('Échange de code invalide');
  });

  it('returns 400 on empty code', async () => {
    const req = new NextRequest('http://localhost/api/auth/exchange', {
      method: 'POST',
      body: JSON.stringify({ code: '' }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(400);
    expect(json.error).toBe('Échange de code invalide');
  });

  it('returns 400 when code is not a string', async () => {
    const req = new NextRequest('http://localhost/api/auth/exchange', {
      method: 'POST',
      body: JSON.stringify({ code: 123 }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it('returns 401 when backend API fails', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ error: 'Invalid code' }),
    });

    const req = new NextRequest('http://localhost/api/auth/exchange', {
      method: 'POST',
      body: JSON.stringify({ code: 'bad-code' }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(401);
    expect(json.error).toBe('Échange de code invalide');
  });

  it('returns 200 and sets 3 cookies on success', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        accessToken: 'new-access',
        expiresIn: 3600,
        refreshToken: 'new-refresh',
        refreshExpiresIn: 86400,
        user: { tenantId: 'tenant-abc' },
      }),
    });

    const req = new NextRequest('http://localhost/api/auth/exchange', {
      method: 'POST',
      body: JSON.stringify({ code: 'valid-code' }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);

    expect(mockCookiesSet).toHaveBeenCalledTimes(3);

    const accessCall = mockCookiesSet.mock.calls.find(
      (c: unknown[]) => c[0] === 'access_token',
    );
    expect(accessCall).toBeDefined();
    expect(accessCall![1]).toBe('new-access');
    expect(accessCall![2].path).toBe('/');
    expect(accessCall![2].maxAge).toBe(3600);

    const tenantCall = mockCookiesSet.mock.calls.find(
      (c: unknown[]) => c[0] === 'tenant_id',
    );
    expect(tenantCall).toBeDefined();
    expect(tenantCall![1]).toBe('tenant-abc');

    const refreshCall = mockCookiesSet.mock.calls.find(
      (c: unknown[]) => c[0] === 'refresh_token',
    );
    expect(refreshCall).toBeDefined();
    expect(refreshCall![1]).toBe('new-refresh');
    expect(refreshCall![2].path).toBe('/api/auth');
    expect(refreshCall![2].maxAge).toBe(86400);
  });
});
